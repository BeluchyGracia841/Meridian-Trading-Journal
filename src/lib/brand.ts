/** The Meridian logo: a globe cut along its meridians, whose middle draws an M. Only M, L, C and Z, so that the screen, a canvas and a PDF read the same shapes. */
export const GLOBE = 'M13.48 11C7.45 16.32 4 23.96 4 32C4 40.04 7.45 47.68 13.48 53L18.11 53C13.59 47.68 11 40.04 11 32C11 23.96 13.59 16.32 18.11 11ZM50.52 11C56.55 16.32 60 23.96 60 32C60 40.04 56.55 47.68 50.52 53L45.89 53C50.41 47.68 53 40.04 53 32C53 23.96 50.41 16.32 45.89 11Z'
export const PEAK = 'M20.76 11L32 29L43.24 11C47.03 16.5 49.13 24.48 48.99 32.78C48.85 41.09 46.48 48.86 42.52 54L37.88 54C39.05 51.28 39.99 47.78 40.62 43.79C41.24 39.8 41.55 35.44 41.49 31.04L32 45L22.51 31.04C22.45 35.44 22.76 39.8 23.38 43.79C24.01 47.78 24.95 51.28 26.12 54L21.48 54C17.52 48.86 15.15 41.09 15.01 32.78C14.87 24.48 16.97 16.5 20.76 11Z'
/** The name, drawn with one line of 5.4 in a box of 0 0 276 40. The third stroke of light is the meridian itself. */
export const WORD = 'M5 36L5 6L20 25L35 6L35 36M52 6.7L74 6.7M52 20L71 20M52 33.3L74 33.3M91 36L91 6.7L105 6.7C109.5 6.7 113.15 10.35 113.15 14.85C113.15 19.35 109.5 23 105 23L91 23M103 23L115 36M148 6.7L157 6.7C164.35 6.7 170.3 12.65 170.3 20C170.3 27.35 164.35 33.3 157 33.3L148 33.3ZM187 4L187 36M201 36L216 7L231 36M247 36L247 8L271 32L271 4'
export const NOON = 'M131 4L131 36'
export type Step = ['M' | 'L' | 'C' | 'Z', ...number[]]
export const steps = (d: string): Step[] => [...d.matchAll(/([MLCZ])([^MLCZ]*)/g)].map(([, k, n]) => [k, ...n.trim().split(/\s+/).filter(Boolean).map(Number)] as Step)
