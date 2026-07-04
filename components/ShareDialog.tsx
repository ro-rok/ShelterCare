'use client'
import { useState } from 'react'
import Modal from './Modal'
import LoadingButton from './LoadingButton'
import toast from 'react-hot-toast'
import { formatDogForWhatsApp } from '@/utils/treatment'
import type { DogDocument } from '@/models/Dog'

interface ShareDialogProps {
  open: boolean
  dog: DogDocument
  onClose: () => void
}

export default function ShareDialog({ open, dog, onClose }: ShareDialogProps) {
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(false)

  // Format dog details for sharing
  const formattedText = formatDogForWhatsApp(dog)

  /**
   * Sub-task 11.2: Implement clipboard functionality
   * Use navigator.clipboard.writeText API
   * Show success toast on copy
   * Handle clipboard API unavailable (fallback message)
   */
  const handleCopyToClipboard = async () => {
    try {
      // Check if clipboard API is available
      if (!navigator.clipboard) {
        toast.error('Clipboard API not available. Please copy manually.')
        return
      }

      setLoading(true)
      await navigator.clipboard.writeText(formattedText)
      setCopied(true)
      toast.success('Copied to clipboard!')

      // Reset copied state after 2 seconds
      setTimeout(() => setCopied(false), 2000)
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to copy'
      toast.error(`Copy failed: ${errorMessage}`)
    } finally {
      setLoading(false)
    }
  }

  /**
   * Sub-task 11.3: Implement WhatsApp share functionality
   * Generate WhatsApp URL with pre-filled text
   * Open URL in new window
   * Handle URL encoding properly
   */
  const handleShareOnWhatsApp = () => {
    try {
      setLoading(true)

      // Encode the text for URL
      const encodedText = encodeURIComponent(formattedText)

      // Generate WhatsApp URL
      // Using the web.whatsapp.com URL for desktop/web sharing
      const whatsappUrl = `https://web.whatsapp.com/send?text=${encodedText}`

      // Open in new window
      window.open(whatsappUrl, '_blank', 'width=800,height=600')

      toast.success('Opening WhatsApp...')
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to open WhatsApp'
      toast.error(`WhatsApp share failed: ${errorMessage}`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Share Dog Details">
      <div className="space-y-4">
        {/* Formatted text display */}
        <div>
          <label className="block text-sm font-medium mb-2">Formatted Details</label>
          <div className="rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 p-4 max-h-96 overflow-y-auto">
            <pre className="text-sm whitespace-pre-wrap break-words font-mono text-gray-700 dark:text-gray-300">
              {formattedText}
            </pre>
          </div>
        </div>

        {/* Info message */}
        <div className="rounded-md bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-3">
          <p className="text-sm text-blue-800 dark:text-blue-200">
            💡 Copy the text below and share it via WhatsApp, email, or any messaging app.
          </p>
        </div>

        {/* Action buttons */}
        <div className="flex gap-3 justify-end pt-4">
          <button
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 rounded-md border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Close
          </button>

          <LoadingButton
            onClick={handleCopyToClipboard}
            loading={loading}
            loadingText="Copying..."
            variant="secondary"
            className={copied ? 'bg-green-600 hover:bg-green-700' : ''}
          >
            {copied ? '✓ Copied' : '📋 Copy to Clipboard'}
          </LoadingButton>

          <LoadingButton
            onClick={handleShareOnWhatsApp}
            loading={loading}
            loadingText="Opening..."
            variant="primary"
          >
            💬 Share on WhatsApp
          </LoadingButton>
        </div>
      </div>
    </Modal>
  )
}
