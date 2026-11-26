"use client"

import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import logo from "@/public/rcf-logo.png"
import Sidebar from "@/components/admin/sidebar"
import MobileNav from "@/components/admin/mobile-nav"
import { roleLabel } from "@/lib/admin/permissions"
import { getAdmin, signOut, type AdminUser } from "@/lib/admin/session"

const UserContext = createContext<AdminUser | null>(null)

// Signed-in admin for any admin page/component
export function useAdmin() {
  const user = useContext(UserContext)
  if (!user) throw new Error("useAdmin must be used inside AdminShell")
  return user
}

// Desktop (lg+): dark page, sidebar on the left, light rounded panel (Figma dashboard frames).
// Phones/tablets (Figma mobile): dark top bar with the role pill, light sheet with rounded top corners,
// bottom tab bar, and a full-screen menu from "More".
// Loads the signed-in admin from Supabase; sends anyone signed out or deactivated to /admin/sign-in.
export default function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [user, setUser] = useState<AdminUser | null>(null)

  useEffect(() => {
    let cancelled = false
    getAdmin().then(async (admin) => {
      if (cancelled) return
      if (!admin || admin.status !== "active") {
        await signOut()
        router.replace("/admin/sign-in")
        return
      }
      setUser(admin)
    })
    return () => {
      cancelled = true
    }
  }, [router])

  if (!user) {
    return <div className="min-h-svh bg-[#1d1c1c]" aria-busy="true" />
  }

  return (
    <UserContext.Provider value={user}>
      <div className="min-h-svh bg-[#1d1c1c]">

        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 hidden w-[260px] lg:block">
          <Sidebar user={user} />
        </aside>

        {/* Phone/tablet top bar: logo, name, role */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-[#1d1c1c] px-5 lg:hidden">
          <Link href="/admin" className="flex items-center gap-2.5">
            <Image src={logo} alt="" className="size-9" />
            <span className="font-serif text-[17px] text-white">RCF UNILORIN PS</span>
          </Link>
          <span className="rounded-full bg-[#00a8e8] px-3 py-1.5 text-[11px] leading-none font-semibold uppercase tracking-[0.06em] text-white">
            {roleLabel[user.role]}
          </span>
        </header>

        {/* Phone/tablet bottom tabs + full-screen menu */}
        <MobileNav user={user} />

        {/* Page panel */}
        <div className="lg:ml-[260px] lg:p-5">
          <main className="min-h-[calc(100svh-64px)] rounded-t-[32px] bg-[#d9d9d9] px-5 pt-6 pb-32 sm:px-8 sm:pt-8 lg:min-h-[calc(100svh-40px)] lg:rounded-[24px] lg:p-10">
            {children}
          </main>
        </div>

      </div>
    </UserContext.Provider>
  )
}
