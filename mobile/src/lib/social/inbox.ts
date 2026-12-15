import type { Href } from 'expo-router'
import { api } from './contacts'

// Notification center (app/src/app/api/inbox): everything notify() told you, newest 50 first.

export type Notice = { id: string; title: string; body: string; url: string; at: number; read?: boolean }

export const listInbox = () => api<{ items: Notice[]; unread: number }>('/api/inbox')
export const markInboxRead = (ids?: string[]) => api('/api/inbox', 'POST', ids ? { action: 'read', ids } : { action: 'read', all: true })

// Top-level web paths that exist on mobile with the same shape. Others (/invite, /invoice, …) fall back to Home.
const MOBILE = new Set(['home', 'activity', 'contacts', 'explore', 'me', 'requests', 'chores', 'gift', 'pot', 'circle', 'jars', 'autopay', 'allowance', 'spends', 'messages', 'trips', 'birthdays', 'packet', 'rates', 'send', 'swap'])

/** Web notification url → mobile route ('/home' when the screen isn't on mobile). */
export function toMobile(url?: string): Href {
  const seg = url?.startsWith('/') ? url.split(/[/?#]/)[1] : ''
  return (seg && MOBILE.has(seg) ? url : '/home') as Href
}
