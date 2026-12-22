const STORE_KEY = "tb:uploads:resume:v1";

type ResumeEntry = {
  id: string;
  tool: string;
  filename: string;
  size: number;
  lastModified: number;
  chunkSize: number;
};

type SessionInfo = {
  id: string;
  tool: string;
  filename: string;
  size: number;
  chunkSize: number;
  totalChunks: number;
  receivedChunks: number[];
  receivedBytes: number;
  expiresAt: number;
};

function fingerprint(file: File, tool: string): string {
  const text = `${tool}|${file.name}|${file.size}|${file.lastModified}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${tool}:${(hash >>> 0).toString(36)}:${file.size}`;
}

function readStore(): Record<string, ResumeEntry> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    return raw && typeof raw === "object" ? raw as Record<string, ResumeEntry> : {};
  } catch {
    return {};
  }
}

function writeStore(value: Record<string, ResumeEntry>) {
  try {
    const keys = Object.keys(value);
    for (const key of keys.slice(0, Math.max(0, keys.length - 80))) delete value[key];
    localStorage.setItem(STORE_KEY, JSON.stringify(value));
  } catch {
    // 无存储权限时依然可以本次上传，只是刷新后不能续传。
  }
}

function remember(key: string, entry: ResumeEntry) {
  const store = readStore();
  store[key] = entry;
  writeStore(store);
}

function forget(key: string) {
  const store = readStore();
  if (!(key in store)) return;
  delete store[key];
  writeStore(store);
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("已取消上传", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException("已取消上传", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
  });
}

function putChunk(
  uploadId: string,
  index: number,
  chunk: Blob,
  signal: AbortSignal,
  onChunkProgress: (loaded: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("已取消上传", "AbortError"));
      return;
    }
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    signal.addEventListener("abort", abort, { once: true });
    const cleanup = () => signal.removeEventListener("abort", abort);
    xhr.open("PUT", `/api/uploads/${uploadId}/chunks/${index}`);
    xhr.responseType = "json";
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onChunkProgress(e.loaded);
    };
    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        const error = new Error(xhr.response?.error || `分片上传失败（${xhr.status}）`) as Error & { status?: number };
        error.status = xhr.status;
        reject(error);
      }
    };
    xhr.onabort = () => {
      cleanup();
      reject(new DOMException("已取消上传", "AbortError"));
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error("分片网络中断"));
    };
    xhr.send(chunk);
  });
}

async function readSession(uploadId: string): Promise<SessionInfo | null> {
  try {
    const res = await fetch(`/api/uploads/${uploadId}`, { cache: "no-store" });
    if (!res.ok) return null;
    return await res.json() as SessionInfo;
  } catch {
    return null;
  }
}

export async function uploadFileInChunks(
  file: File,
  options: {
    tool: string;
    fileCount: number;
    totalBytes: number;
    signal: AbortSignal;
    onProgress: (loaded: number, total: number, resumed: boolean) => void;
  }
): Promise<{ uploadId: string; resumed: boolean }> {
  const key = fingerprint(file, options.tool);
  const store = readStore();
  const saved = store[key];
  let info: SessionInfo | null = null;
  let resumed = false;
  if (saved && saved.tool === options.tool && saved.size === file.size && saved.lastModified === file.lastModified) {
    const existing = await readSession(saved.id);
    if (existing && existing.tool === options.tool && existing.size === file.size) {
      info = existing;
      resumed = existing.receivedChunks.length > 0;
    } else {
      forget(key);
    }
  }
  if (!info) {
    const res = await fetch("/api/uploads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tool: options.tool,
        filename: file.name,
        size: file.size,
        fileCount: options.fileCount,
        totalBytes: options.totalBytes,
      }),
    });
    const data = await res.json().catch(() => ({})) as Partial<SessionInfo> & { error?: string };
    if (!res.ok || !data.id || !data.chunkSize) {
      throw new Error(data.error || "无法开始上传，请重试");
    }
    info = {
      id: data.id,
      tool: options.tool,
      filename: data.filename || file.name,
      size: file.size,
      chunkSize: data.chunkSize,
      totalChunks: data.totalChunks ?? Math.ceil(file.size / data.chunkSize),
      receivedChunks: [],
      receivedBytes: 0,
      expiresAt: data.expiresAt ?? 0,
    };
    remember(key, {
      id: info.id,
      tool: options.tool,
      filename: file.name,
      size: file.size,
      lastModified: file.lastModified,
      chunkSize: info.chunkSize,
    });
  }

  const have = new Set(info.receivedChunks);
  let uploadedBytes = info.receivedBytes;
  options.onProgress(uploadedBytes, file.size, resumed);
  for (let index = 0; index < info.totalChunks; index++) {
    if (have.has(index) || options.signal.aborted) continue;
    const start = index * info.chunkSize;
    const end = Math.min(file.size, start + info.chunkSize);
    const blob = file.slice(start, end);
    let attempt = 0;
    while (true) {
      try {
        await putChunk(info.id, index, blob, options.signal, (within) => {
          options.onProgress(uploadedBytes + Math.min(within, blob.size), file.size, resumed);
        });
        uploadedBytes += blob.size;
        options.onProgress(uploadedBytes, file.size, resumed);
        break;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") throw new Error("已停止上传，已上传分片会保留，可稍后继续");
        const status = (e as { status?: number }).status;
        if (status === 410 || status === 409 || status === 404) {
          forget(key);
          throw new Error("上传会话已过期，请重新点击提交");
        }
        attempt++;
        if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
          throw new Error(e instanceof Error ? e.message : "分片上传失败");
        }
        if (attempt >= 3) {
          throw new Error("网络中断，已上传分片会保留；重新点击提交即可续传");
        }
        await delay(600 * attempt, options.signal);
      }
    }
  }
  return { uploadId: info.id, resumed };
}

export function clearUploadResume(tool: string, file: File) {
  forget(fingerprint(file, tool));
}
