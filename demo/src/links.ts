/* Where the website and demo live. Built on their own they sit at the root; built into the working app
   (`--mode hosted`) they are served at / and /demo, with their files under /site-files/. */
const env = (import.meta as unknown as { env: { MODE: string; BASE_URL: string } }).env
const hosted = env.MODE === 'hosted'

/** A file from demo/public. */
export const asset = (name: string) => env.BASE_URL + name
export const HOME = hosted ? '/' : '../'
export const demoLink = (query: string) => (hosted ? '/demo' : './app/') + query
/** There is a working app to sign in to only in the hosted build. */
export const SIGN_IN = hosted ? '/app/login' : null
