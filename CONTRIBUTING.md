# Contributing to RuXt

Thank you for helping. Please keep changes small and focused.

## Before you start

- For a large change, open an issue first, so we can agree on the idea.
- Never commit your own `data/`, `agents/`, `outputs/` or `.env` files. They are in `.gitignore`.
- Never put passwords, API keys or personal data in code, issues or screenshots.

## Run RuXt for development

```bash
npm install
PORT=12400 npm start
```

Using another port keeps your installed RuXt (port 12345) running.

## Pull requests

- Describe what changed and how you tested it, on Mac, Windows or both.
- Run `node --check server.js` and `node --check dist/app.js`.
- Windows scripts: no hidden PowerShell, no `-ExecutionPolicy Bypass`, and never turn off a security feature.
- By sending a pull request, you agree that your contribution is shared under the MIT License.

## Code of conduct

Be kind and respectful. We may remove comments, issues or pull requests that are not.
