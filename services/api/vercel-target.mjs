// This module is shared by Vercel's build config and runtime. No keys belong here.
const production = 'https://vision-tech-chi.vercel.app';
const stagingBranch = 'feature/visiontech-staging-infrastructure';

export function vercelDatabase(env) {
  if (env.VISIONTECH_CORE_API !== 'enabled') return null;
  if (env.VERCEL_ENV === 'production' && env.APP_ORIGIN === production) {
    return 'https://lykktomzwupfzxvovubo.supabase.co';
  }
  if (env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === stagingBranch &&
      /^[a-z0-9-]+\.vercel\.app$/.test(env.VERCEL_BRANCH_URL || '') &&
      env.APP_ORIGIN === 'https://' + env.VERCEL_BRANCH_URL && env.APP_ORIGIN !== production) {
    return 'https://fszrsispjxunckknphaw.supabase.co';
  }
  return null;
}
