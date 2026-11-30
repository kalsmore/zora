import { notFound } from 'next/navigation'
import AgencyMorning from '@/components/AgencyMorning'
import { DemoTimer } from '@/components/DemoTimer'
import { demoOn } from '@/lib/demo'

export const metadata = { title: 'Demo' }

export const dynamic = 'force-dynamic' // read the switch at request time, not at build time
export default function DemoPage() {
  if (!demoOn()) notFound()
  return <><DemoTimer /><AgencyMorning /></>
}
