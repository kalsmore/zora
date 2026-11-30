// The public demo and the contractor preview run only on the separate sales deployment (ENABLE_DEMO_ROUTES=true).
export const demoOn = () => process.env.ENABLE_DEMO_ROUTES === 'true'
