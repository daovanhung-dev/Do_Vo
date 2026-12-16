import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  functions: {
    dovoapi: {
      name: "Do Vo API",
      source: "functions/dovoapi/index.ts",
      env: {
        ADMIN_PASSWORD: { value: process.env.ADMIN_PASSWORD, required: true },
        APP_SECRET: { value: process.env.APP_SECRET, required: true },
        APP_ORIGINS: { value: process.env.APP_ORIGINS, required: true },
      },
    },
  },
});
