import ShelterApp from '@/components/rounds/production/ShelterApp'

// The app lives in the layout so it is never remounted between addresses, and unsaved text survives.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ShelterApp />
      {children}
    </>
  )
}
