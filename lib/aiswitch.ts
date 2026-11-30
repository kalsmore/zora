// Paid Claude calls stay OFF until AI_ENABLED=1 is set in Vercel. OpenRouter (for testing) is on whenever its key is set.
export const anthropicOn = () => process.env.AI_ENABLED === '1' && !!process.env.ANTHROPIC_API_KEY
// Providers without a HIPAA BAA (OpenRouter, Gemini) never see real data until the owner accepts that in AI_NO_BAA_OK=1. Every AI path checks this one rule.
export const noBaaBlocked = () => process.env.DEMO_MODE !== '1' && process.env.AI_NO_BAA_OK !== '1'
export const openrouterOn = () => !!process.env.OPENROUTER_API_KEY
