'use client'
import { Toaster } from 'react-hot-toast'

export default function ToastProvider() {
  return (
    <Toaster 
      position="top-right" 
      toastOptions={{ 
        duration: 3500,
        style: {
          background: 'var(--toast-bg, #fff)',
          color: 'var(--toast-color, #333)',
          border: '1px solid var(--toast-border, #e5e7eb)',
          borderRadius: '8px',
          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
        },
        success: {
          iconTheme: {
            primary: '#10b981',
            secondary: '#fff',
          },
        },
        error: {
          iconTheme: {
            primary: '#ef4444',
            secondary: '#fff',
          },
        },
      }} 
    />
  )
}


