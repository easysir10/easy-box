# 参与贡献

感谢你愿意改进 EasyBox。

## 开始之前

- 安全漏洞请通过 [SECURITY.md](SECURITY.md) 私下报告。
- 大型功能或界面重构建议先创建 Issue 说明使用场景和实现思路。
- 不要提交生产密钥、用户文件、数据库备份、私密日志、真实用户截图或未获授权的第三方代码。
- 新工具需要同时考虑文件大小、超时、内存占用、失败退额度、文件清理和资源滥用风险。

## 开发与验证

```bash
npm install
cp .env.example .env
npm run typecheck
npm run build
```

需要运行完整冒烟测试时，启动 MySQL 和 mock 邮件渠道并执行：

```bash
SMOKE_BASE=http://127.0.0.1:3111 \
SMOKE_ADMIN_PASSWORD='服务端使用的管理员密码' \
npm run smoke
```

提交前请确认：

- 修改没有引入真实凭据或个人信息；
- 用户可见文案不承诺付费功能或站内购买；
- 新接口有登录、归属、限流和输入校验；
- 文件处理失败不会错误扣减用户额度；
- 相关测试和构建通过。

## 许可证与提交署名

项目以 **AGPL-3.0-only** 发布。除非你在提交中明确说明，你提交的贡献将被视为按照同一许可证授权给项目和下游用户。

请使用 Git 的 `-s` 参数签署 [Developer Certificate of Origin 1.1](https://developercertificate.org/)：

```bash
git commit -s -m "fix: describe the change"
```

`Signed-off-by` 表示你确认自己有权提交该贡献并同意 DCO 条款。请勿提交来源不明或与 AGPL 不兼容的代码、字体、图片、模型或其他素材。

## Pull Request

请尽量保持一个 Pull Request 只处理一个主题，并在说明中写明：

- 修改了什么；
- 为什么需要；
- 如何验证；
- 是否影响隐私、文件保留、免费额度或安全边界。
