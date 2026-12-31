'use client'
/* The working app: the Rounds screens over the real API. Loaded in the browser only. */
import { httpApi } from '@/lib/client/rounds-http'
import { AppRoot } from '../kit/app'
import { Shell } from '../app/main'
import { photoPicture } from './photo'

const api = httpApi(), picture = photoPicture(api)
export default function Root() { return <AppRoot api={api} picture={picture}><Shell /></AppRoot> }
