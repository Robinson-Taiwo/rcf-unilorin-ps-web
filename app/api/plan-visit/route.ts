import { NextResponse, type NextRequest } from "next/server"
import { supabasePublic } from "@/lib/supabase/public"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// { serviceId, date, name, phone, people, firstTime, notes, tripId }
// -> { status: "ok" | "invalid" | "trip_full" | "trip_closed" | "error" }
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const name = typeof b?.name === "string" ? b.name.trim() : ""
  const phone = typeof b?.phone === "string" ? b.phone.replace(/\s+/g, "") : ""
  const people = Number(b?.people)
  const date = typeof b?.date === "string" ? b.date : ""
  const serviceId = typeof b?.serviceId === "string" ? b.serviceId : ""
  const notes = typeof b?.notes === "string" ? b.notes.trim().slice(0, 500) : ""
  const tripId = typeof b?.tripId === "string" && UUID.test(b.tripId) ? b.tripId : null

  if (
    name.length < 2 || name.length > 100 || !/^0\d{10}$/.test(phone) ||
    !Number.isInteger(people) || people < 1 || people > 20 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) || !serviceId || typeof b?.firstTime !== "boolean"
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 400 })
  }

  const { data, error } = await supabasePublic().rpc("plan_visit", {
    p_service_key: serviceId,
    p_date: date,
    p_name: name,
    p_phone: phone,
    p_people: people,
    p_first_time: b.firstTime,
    p_notes: notes || null,
    p_trip_id: tripId,
  })
  if (error) return NextResponse.json({ status: "error" }, { status: 500 })
  return NextResponse.json({ status: data })
}
