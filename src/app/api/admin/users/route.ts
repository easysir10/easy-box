import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { listUsers } from "@/lib/store";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "未登录" }, { status: 401 });
  const users = await listUsers(200);
  return NextResponse.json({
    users: users.map((u) => ({
      id: u.id,
      username: u.username,
      points: u.points,
      status: u.status,
      channel: u.channel,
      createdAt: u.createdAt,
    })),
  });
}
