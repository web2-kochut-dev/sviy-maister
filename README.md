# Свої у Львові

Лендинг допоміжної служби Василя Потапчука (Львів). Angular 20 + SSR + PrimeNG (тема Aura).

## Швидкий старт

```bash
npm install
npm start
```

## Розгортання на сервері

Проєкт запускається в Docker і підключається до спільної мережі
`proxy_net`, яку використовує Nginx Proxy Manager.

```bash
docker compose up -d --build
docker compose ps
```

Сайт доступний через домен `sviy-maister.com`. Порт 3005 слухає лише на `127.0.0.1` (перевірка з сервера: `http://127.0.0.1:3005/`).
Коли домен буде готовий, у Nginx Proxy Manager потрібно створити proxy host
на `svoyi-u-lvovi-web:80` і випустити SSL-сертифікат.

## AI-інструменти (Claude Code)

- **Skills**: `.claude/skills/angular-developer`, `.claude/skills/angular-new-app` — офіційні скіли Angular (github.com/angular/skills)
- **MCP**: `.mcp.json` — Angular CLI MCP (`@angular/cli mcp`) та PrimeNG MCP (`@primeng/mcp`). Після відкриття проєкту в Claude Code перевірте підключення командою `/mcp`.
- UX-тексти всіх секцій: `src/app/data/site-content.ts` (бриф — Notion-сторінка «Василь Потапчук», конкурент — domovasluzhba.ua)

---

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 20.3.27.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Karma](https://karma-runner.github.io) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
