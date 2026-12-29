// A phone runs the core of a debug build as well. Unoptimized it needs several times as long for each step there, and so
// do the database and everything else it is made of. A build for a phone is therefore optimized, whichever profile it
// has. Whatever is set in the environment goes first.
const OPTIMIZED = { CARGO_PROFILE_DEV_OPT_LEVEL: '2', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_PROFILE_DEV_INCREMENTAL: 'false', CARGO_PROFILE_DEV_STRIP: 'symbols' }

export const phoneBuild = (args: readonly string[], env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  ['android', 'ios'].includes(args[0] ?? '') && args[1] === 'build' ? { ...OPTIMIZED, ...env } : env
