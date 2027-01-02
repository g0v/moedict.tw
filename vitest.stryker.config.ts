import { defineConfig } from "vite-plus";
import moedictConfig from "./vite.config";

export default defineConfig((env) => {
  const config = moedictConfig(env);
  return {
    ...config,
    // Worker integration tests run separately, outside the Stryker sandbox.
    test: { ...config.test, project: ["unit"] },
  };
});
