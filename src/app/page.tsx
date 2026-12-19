"use client";
import React, { useEffect } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";

import Navbar from "@/components/navbar/Navbar";
import Hero from "@/components/hero/Hero";
import About from "@/components/about/About";
import FAQ from "@/components/faq/Faq";
import Workshops from "@/components/workshops/Workshops";
import WorkshopNotice from "@/components/workshops/WorkshopNotice";
import { SponsorData } from "@/components/sponsor/SponsorData";
/* Kept for future use */
/* import { Prizes } from "@/components/prizes/Prizes"; */

// Lazy load heavy components that are below the fold
const Sponsor = dynamic(() => import("@/components/sponsor/Sponsor"), {
  loading: () => (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-rh-yellow"></div>
    </div>
  ),
});

const Contact = dynamic(() => import("@/components/contact/Contact"));
const Footer = dynamic(() => import("@/components/footer/Footer"));

export default function Home() {
  // Scroll to section when landing on home with hash (e.g. from Gallery nav)
  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
    if (!hash) return;
    const scrollToSection = () => {
      const el = document.getElementById(hash);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    };
    const t = setTimeout(scrollToSection, 100);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="min-h-screen overflow-x-hidden">
      {/* Single static background shared by every section */}
      <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
        <Image
          src="/assets/rh_27/rh_27_folder/rh_27_bg.png"
          alt=""
          fill
          className="object-cover object-center"
          priority
          quality={75}
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/75" />
      </div>
      <Navbar />
      <main className="relative">
        <Hero />
        <About />
        <FAQ />
        <Workshops />
        <Sponsor sponsors={SponsorData} />
        {/* Temporarily hidden - uncomment to enable prizes section */}
        {/* <Prizes /> */}
        <Contact />
      </main>
      <WorkshopNotice />
      <Footer />
    </div>
  );
}
