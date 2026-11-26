import PlanVisit from "@/components/PlanVisit";
import SiteFooter from "@/components/site-footer";
import SiteNav from "@/components/site-nav";

export default function PlanYourVisitPage() {
    return (
        <section className="flex flex-col" >
            <SiteNav />


            <main className="flex min-h-screen items-center justify-center bg-[#d9d9d9] px-4  flex-col py-16">
                <PlanVisit />

            </main>
            <SiteFooter />
        </section>
    );
}