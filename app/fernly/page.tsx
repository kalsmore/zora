import '@fontsource-variable/plus-jakarta-sans'
import './fernly.css'
import { me } from '@/lib/db'
import FernlyDemo from '@/components/ui/fernly-project-dashboard-demo'

export const metadata = { title: 'Fernly dashboard' }

// The Fernly project dashboard (sample data only, nothing is saved). Signed-in staff only: the proxy is routing, not auth.
export default async function FernlyPage() {
  await me()
  return <FernlyDemo />
}
