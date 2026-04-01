/**
 * PTT Accessibility Law — ρ_bio, ρ_uv, ρ_D
 *
 * The accessibility functional describes how accessible a given energy scale
 * λ is to biological (rho_bio), ultraviolet (rho_uv), and digital (rho_D)
 * operating channels.
 */

/**
 * rho_bio(lambda_eV) — biological accessibility window.
 * Gaussian in log-energy, centered on 0.025 eV (thermal/IR).
 * rho_bio = exp(-(ln(lambda_eV / 0.025))^2 / 8)
 */
export function rhoBio(lambdaEV: number): number {
  const lnRatio = Math.log(lambdaEV / 0.025);
  return Math.exp(-(lnRatio * lnRatio) / 8);
}

/**
 * rho_uv(lambda_GeV) — ultraviolet accessibility.
 * Sigmoid: rho_uv = 1 / (1 + (1e12 / lambda_GeV))
 * Approaches 1 at high energy, 0 at low energy.
 */
export function rhoUV(lambdaGeV: number): number {
  return 1 / (1 + 1e12 / lambdaGeV);
}

/**
 * rho_D(lambda_eV, lambda_GeV) — combined digital-layer accessibility.
 * Union of bio and UV windows (inclusion-exclusion):
 * rho_D = rho_bio + rho_uv - rho_bio * rho_uv
 */
export function rhoD(lambdaEV: number, lambdaGeV: number): number {
  const bio = rhoBio(lambdaEV);
  const uv = rhoUV(lambdaGeV);
  return bio + uv - bio * uv;
}
