"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

export default function ClientHome() {
  const router = useRouter()

  useEffect(() => {
    router.replace("/client/dashboard")
  }, [router])

  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-16 w-24 items-center justify-center rounded-2xl border border-desert-400/30 bg-charcoal-800 animate-pulse">
          {/* Logo ikon resmi SANATA (Brand Guideline) — cincin saling terhubung, artwork solid */}
          <img src="/brand/sanata-logo-icon.png" alt="SANATA" className="h-8 w-auto" />
        </div>
        <p className="text-charcoal-300">Memuat...</p>
      </div>
    </div>
  )
}
