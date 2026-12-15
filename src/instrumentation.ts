export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateProductionEnv } = await import("@/lib/server/envValidation");
    const result = validateProductionEnv(process.env);
    for (const warning of result.warnings) {
      console.warn(`[captenly:env-warn] ${warning}`);
    }
    if (!result.ok) {
      throw new Error(`[captenly:env-fatal] ${result.errors.join(" | ")}`);
    }
  }
}
