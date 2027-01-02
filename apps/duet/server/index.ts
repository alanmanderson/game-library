import { createApplication } from './app.js';

const application = await createApplication();
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

application.http.listen(port, host, () => {
  console.log(`Duet is ready at http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void application.close().then(() => process.exit(0));
  });
}
