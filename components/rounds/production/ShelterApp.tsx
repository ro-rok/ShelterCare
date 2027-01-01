'use client'
import dynamic from 'next/dynamic'

// Nothing about a record is rendered on the server: the screens start once the browser has asked who is signed in.
const Root = dynamic(() => import('./root'), { ssr: false, loading: () => <p role="status" style={{ padding: 24 }}>Checking your access</p> })
export default function ShelterApp() { return <Root /> }
