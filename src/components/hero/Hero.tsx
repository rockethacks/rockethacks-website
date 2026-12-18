"use client";
import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { alegreyaSansSC, josefinSans } from "../../app/fonts/fonts";
import { createClient } from "@/lib/supabase/client";

export default function Hero() {
  const [applicationsOpen, setApplicationsOpen] = useState<boolean | null>(null);
  const [applyHref, setApplyHref] = useState("/signup");

  useEffect(() => {
    const supabase = createClient();

    async function checkStatus() {
      const { data, error } = await supabase.rpc("is_applications_open");
      if (error || typeof data !== "boolean") {
        setApplicationsOpen(false);
        return;
      }
      setApplicationsOpen(data);

      if (data) {
        const { data: { user } } = await supabase.auth.getUser();
        setApplyHref(user ? "/apply" : "/signup");
      }
    }

    checkStatus();
  }, []);

  return (
    <div className="pt-24 sm:pt-20">
      {/* Spacer for fixed navbar - increased for smaller screens */}
      <section
        id="home"
        className="home text-white relative text-center overflow-hidden flex items-center justify-center"
        style={{
          minHeight: "calc(100dvh - 80px)", // Dynamic viewport minus navbar
          paddingTop: "max(3rem, 8vh)", // Increased from 2rem/5vh to 3rem/8vh
          paddingBottom: "max(2rem, 5vh)",
        }}
      >
        {/* Background Image */}
        <div className="absolute -inset-y-20 inset-x-0 scale-[1.08]">
          <Image
            src="/assets/rh_27/rh_27_folder/rh_27_bg.png"
            alt="RocketHacks 2027 Background"
            fill
            className="object-cover object-center"
            priority
            quality={75}
            sizes="100vw"
            placeholder="blur"
            blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCdABmX/9k="
          />
        </div>

        {/* Gradient overlay for better text readability */}
        <div className="absolute inset-0 z-[7] bg-gradient-to-b from-black/40 via-transparent to-black/60"></div>

        {/* Content - Viewport-aware spacing */}
        <div className="relative z-10 w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Centered Content */}
          <div className="text-center space-y-[clamp(1rem,3vh,2rem)] animate-slide-up">
            {/* Main Heading */}
            <div className="flex justify-center">
              <Image
                src="/assets/rh_27/rh_27_folder/rh_27_logo_cropped.png"
                alt="RocketHacks 2027 - Leap Beyond Limits"
                width={900}
                height={450}
                priority
                className="w-[80%] max-w-[30rem] h-auto object-contain"
              />
            </div>

            {/* Event Details - Compact on small screens */}
            <div
              className="glass rounded-2xl max-w-2xl mx-auto"
              style={{
                padding: "clamp(1.25rem, 3vw, 2.5rem)",
              }}
            >
              <h3
                className={`${josefinSans.className} text-rh-yellow font-bold`}
                style={{
                  fontSize: "clamp(1.25rem, 4vw, 2.5rem)",
                  marginBottom: "clamp(0.75rem, 1.5vh, 1.25rem)",
                }}
              >
                February 27-28, 2027
              </h3>
              <div
                className={`${alegreyaSansSC.className} text-rh-white/90 leading-relaxed space-y-2`}
                style={{
                  fontSize: "clamp(1rem, 2.5vw, 1.5rem)",
                }}
              >
                {applicationsOpen === true ? (
                  <Link
                    href={applyHref}
                    className={`${josefinSans.className} inline-flex items-center gap-2 px-8 py-3 rounded-xl font-bold text-[#0B1A12] bg-[#A3D977] hover:bg-[#8FC65E] active:bg-[#7AB550] transition-colors duration-200 shadow-lg`}
                    style={{ fontSize: "clamp(1rem, 2.5vw, 1.4rem)" }}
                  >
                    Apply Now
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 flex-shrink-0">
                      <path fillRule="evenodd" d="M3 10a.75.75 0 01.75-.75h10.638L10.23 5.29a.75.75 0 111.04-1.08l5.5 5.25a.75.75 0 010 1.08l-5.5 5.25a.75.75 0 11-1.04-1.08l4.158-3.96H3.75A.75.75 0 013 10z" clipRule="evenodd" />
                    </svg>
                  </Link>
                ) : (
                  <p className="font-semibold text-rh-yellow/90">
                    Registration opens soon.
                  </p>
                )}
                <p
                  className="text-rh-white/80"
                  style={{ fontSize: "clamp(0.875rem, 2.5vw, 1.25rem)" }}
                >
                  University of Toledo
                </p>
                <p
                  className="text-rh-white/80"
                  style={{ fontSize: "clamp(0.875rem, 2.5vw, 1.25rem)" }}
                >
                  College of Engineering
                </p>
              </div>
            </div>

            {/* Location - Compact */}
            <div style={{ marginTop: "clamp(1rem, 2vh, 2rem)" }}>
              <Link
                href="https://www.google.com/maps/place/University+of+Toledo+College+of+Engineering/@41.6562443,-83.6111421,17.04z/data=!4m10!1m2!2m1!1suniversity+of+toledo+engineering!3m6!1s0x883c78b11a8e7c21:0x94cf93f50c1b110f!8m2!3d41.6557317!4d-83.6063728!15sCiB1bml2ZXJzaXR5IG9mIHRvbGVkbyBlbmdpbmVlcmluZ1oiIiB1bml2ZXJzaXR5IG9mIHRvbGVkbyBlbmdpbmVlcmluZ5IBFXVuaXZlcnNpdHlfZGVwYXJ0bWVudJoBJENoZERTVWhOTUc5blMwVkpRMEZuU1VSYWMwNUhkREpuUlJBQqoBVAoJL20vMDJrbG55EAEyHxABIhuAkM289MsT1UCrbBdJG1-sfW28zZ-RFzOAfsAyJBACIiB1bml2ZXJzaXR5IG9mIHRvbGVkbyBlbmdpbmVlcmluZ-ABAPoBBAgAED4!16s%2Fg%2F11c555sm9s?entry=ttu&g_ep=EgoyMDI1MTExMS4wIKXMDSoASAFQAw%3D%3D"
                target="_blank"
                rel="noopener noreferrer"
                className={`${alegreyaSansSC.className} inline-flex items-center text-rh-white/80 hover:text-rh-yellow transition-colors duration-300 group`}
                style={{
                  gap: "clamp(0.5rem, 1vw, 0.75rem)",
                  fontSize: "clamp(0.875rem, 2.5vw, 1.25rem)",
                }}
                aria-label="View location on Google Maps"
              >
                <svg
                  className="group-hover:scale-110 transition-transform flex-shrink-0"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                  style={{
                    width: "clamp(1.25rem, 3vw, 2rem)",
                    height: "clamp(1.25rem, 3vw, 2rem)",
                  }}
                >
                  <path
                    fillRule="evenodd"
                    d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="underline decoration-rh-yellow/50 group-hover:decoration-rh-yellow">
                  University of Toledo, Toledo, OH
                </span>
              </Link>
            </div>

            {/* Scroll Indicator - Hidden on very small screens */}
            <div
              className="hidden sm:flex justify-center"
              style={{ marginTop: "clamp(1rem, 2vh, 1.5rem)" }}
            >
              <div className="w-6 h-10 border-2 border-rh-white/50 rounded-full flex justify-center animate-bounce">
                <div className="w-1 h-3 bg-rh-yellow rounded-full mt-2 animate-pulse"></div>
              </div>
            </div>
          </div>

          {/* Floating Elements - Viewport aware positioning */}
          <div
            className="absolute left-[5%] w-4 h-4 bg-rh-yellow rounded-full animate-float opacity-60"
            style={{ top: "max(120px, 12vh)" }}
          ></div>
          <div
            className="absolute right-[10%] w-6 h-6 bg-rh-orange rounded-full animate-float opacity-40"
            style={{ top: "max(160px, 18vh)", animationDelay: "1s" }}
          ></div>
          <div
            className="absolute left-[10%] w-3 h-3 bg-green-400 rounded-full animate-float opacity-70 hidden md:block"
            style={{ bottom: "max(120px, 12vh)", animationDelay: "2s" }}
          ></div>
          <div
            className="absolute right-[5%] w-5 h-5 bg-rh-pink rounded-full animate-float opacity-50 hidden md:block"
            style={{ bottom: "max(80px, 8vh)", animationDelay: "0.5s" }}
          ></div>
        </div>
      </section>
    </div>
  );
}
