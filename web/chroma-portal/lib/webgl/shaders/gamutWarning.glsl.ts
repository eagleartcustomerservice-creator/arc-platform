/**
 * Gamut warning is now consolidated into the soft-proof shader.
 * This re-export exists for backward compatibility with imports
 * that reference GAMUT_WARNING_FRAG.
 *
 * @see softProof.glsl.ts — single pass: soft-proof LUT + gamut warning overlay
 */
export { SOFT_PROOF_FRAG as GAMUT_WARNING_FRAG } from './softProof.glsl';
