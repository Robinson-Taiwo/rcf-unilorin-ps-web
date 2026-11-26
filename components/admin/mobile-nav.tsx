"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Bus, CalendarDays, CircleCheck, Ellipsis, FileText, Gift, House, Mail, MessageCircle, Mic, Users, X, type LucideIcon } from "lucide-react"
import logo from "@/public/rcf-logo.png"
import { can, roleLabel, type Permission } from "@/lib/admin/permissions"
import { initials, signOut, type AdminUser } from "@/lib/admin/session"
import { db, useLoad } from "@/lib/admin/data"
import { adminCaps } from "@/components/admin/ui"

type Item = { label: string; href: string; icon: LucideIcon; permission: Permission; badge?: "testimonies" | "messages" }

// Bottom tab bar (Figma mobile): Home, Check-in, Transport, Review, More
const tabs: Item[] = [
  { label: "Home", href: "/admin", icon: House, permission: "dashboard" },
  { label: "Check-in", href: "/admin/check-in", icon: CircleCheck, permission: "check-in" },
  { label: "Transport", href: "/admin/transport", icon: Bus, permission: "transport" },
  { label: "Review", href: "/admin/testimonies", icon: MessageCircle, permission: "testimonies", badge: "testimonies" },
]

// Full-screen menu (opened from "More")
const manage: Item[] = [
  { label: "Dashboard", href: "/admin", icon: House, permission: "dashboard" },
  { label: "Check-In", href: "/admin/check-in", icon: CircleCheck, permission: "check-in" },
  { label: "Transport", href: "/admin/transport", icon: Bus, permission: "transport" },
  { label: "Giving", href: "/admin/giving", icon: Gift, permission: "giving" },
  { label: "Sermons", href: "/admin/sermons", icon: Mic, permission: "sermons" },
  { label: "Events", href: "/admin/events", icon: CalendarDays, permission: "events" },
  { label: "Submissions", href: "/admin/testimonies", icon: MessageCircle, permission: "testimonies", badge: "testimonies" },
  { label: "Messages", href: "/admin/messages", icon: Mail, permission: "messages", badge: "messages" },
]

const administration: Item[] = [
  { label: "Users & Roles", href: "/admin/users", icon: Users, permission: "users" },
  { label: "Activity Log", href: "/admin/activity", icon: FileText, permission: "activity" },
]

export default function MobileNav({ user }: { user: AdminUser }) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)

  // Badge counts: submissions waiting for review, unread messages
  const { data: badges } = useLoad(async () => {
    const [subs, msgs] = await Promise.all([
      can(user, "testimonies") ? db().from("submissions").select("id", { count: "exact", head: true }).eq("status", "pending") : { count: 0 },
      can(user, "messages") ? db().from("messages").select("id", { count: "exact", head: true }).eq("is_read", false).eq("archived", false) : { count: 0 },
    ])
    return { testimonies: subs.count ?? 0, messages: msgs.count ?? 0 } as Record<string, number>
  }, [pathname])

  // Stop the page behind the menu from scrolling
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : ""
    return () => {
      document.body.style.overflow = ""
    }
  }, [open])

  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href))

  const menuLink = (item: Item) => {
    const active = isActive(item.href)
    const count = item.badge ? badges?.[item.badge] : 0
    const Icon = item.icon
    return (
      <li key={item.href + item.label}>
        <Link
          href={item.href}
          onClick={() => setOpen(false)}
          aria-current={active ? "page" : undefined}
          className={`flex h-[52px] items-center gap-4 rounded-[12px] px-3.5 text-[16px] ${active ? "bg-white/10 font-semibold text-white" : "text-white/85"}`}
        >
          <Icon className="size-5 shrink-0" strokeWidth={1.75} />
          <span className="flex-1 truncate">{item.label}</span>
          {count ? <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#00a8e8] text-[12px] font-semibold text-white">{count}</span> : null}
        </Link>
      </li>
    )
  }

  return (
    <>
      {/* Bottom tab bar */}
      <nav aria-label="Admin" className="fixed inset-x-0 bottom-0 z-40 flex items-start justify-around bg-[#1d1c1c] px-2 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        {tabs.filter((t) => can(user, t.permission)).map((t) => {
          const active = isActive(t.href)
          const count = t.badge ? badges?.[t.badge] : 0
          const Icon = t.icon
          return (
            <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className="flex min-w-16 flex-col items-center gap-1 text-[11px]">
              <span className={`relative flex h-8 w-16 items-center justify-center rounded-full transition-colors ${active ? "bg-white/10 text-white" : "text-white/70"}`}>
                <Icon className="size-[22px]" strokeWidth={1.75} />
                {count ? <span className="absolute top-0 right-1.5 flex size-5 items-center justify-center rounded-full bg-[#00a8e8] text-[11px] font-semibold text-white">{count}</span> : null}
              </span>
              <span className={active ? "font-semibold text-white" : "text-white/70"}>{t.label}</span>
            </Link>
          )
        })}
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="flex min-w-16 cursor-pointer flex-col items-center gap-1 text-[11px]">
          <span className="flex h-8 w-16 items-center justify-center rounded-full text-white/70">
            <Ellipsis className="size-[22px]" strokeWidth={1.75} />
          </span>
          <span className="text-white/70">More</span>
        </button>
      </nav>

      {/* Full-screen menu */}
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#1d1c1c] lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
          <div className="flex items-center justify-between px-5 pt-3 pb-4">
            <Link href="/admin" onClick={() => setOpen(false)} className="flex items-center gap-2.5">
              <Image src={logo} alt="" className="size-9" />
              <span className="font-serif text-[17px] text-white">RCF UNILORIN PS</span>
            </Link>
            <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white">
              <X className="size-5" />
            </button>
          </div>

          <div className="mx-5 flex items-center gap-3 rounded-[20px] bg-white/[0.07] p-3.5">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#00a8e8] text-[15px] font-semibold text-[#1c1c1c]">{initials(user.name)}</span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-[16px] font-semibold text-white">{user.name}</span>
              <span className="text-[13px] text-white/60">{roleLabel[user.role]}</span>
            </span>
          </div>

          <nav aria-label="Admin menu" className="mt-6 flex flex-col gap-5 px-4">
            <div className="flex flex-col gap-2">
              <p className={`${adminCaps} px-3.5 text-white/55`}>Manage</p>
              <ul className="flex flex-col gap-0.5">{manage.filter((i) => can(user, i.permission)).map(menuLink)}</ul>
            </div>
            {administration.some((i) => can(user, i.permission)) && (
              <div className="flex flex-col gap-2">
                <p className={`${adminCaps} px-3.5 text-white/55`}>Administration</p>
                <ul className="flex flex-col gap-0.5">{administration.filter((i) => can(user, i.permission)).map(menuLink)}</ul>
              </div>
            )}
          </nav>

          <div className="mt-auto px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={async () => {
                await signOut()
                router.replace("/admin/sign-in")
                router.refresh()
              }}
              className="h-12 w-full cursor-pointer rounded-[14px] border border-white/30 text-[16px] font-semibold text-white"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </>
  )
}
