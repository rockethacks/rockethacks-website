import React from "react";
import Image from "next/image";
import Link from "next/link";
import { FaAws, FaHandshake, FaRocket } from "react-icons/fa";
import { DiGithubFull } from "react-icons/di";
import { HiMail } from "react-icons/hi";
import { terminal } from "@/app/fonts/fonts";
import { GlassCard } from "../ui/glass-card";
import { ModernButton } from "../ui/modern-button";
import { AnimatedIcon } from "../ui/animated-icon";

// defining SponsorType and SponsorProps
export type SponsorType = {
  type: "image" | "icon";
  src?: string;
  icon?: "github" | "aws";
  alt: string;
  link: string;
  tier?: "platinum" | "gold" | "silver" | "bronze" | "partner";
};

interface SponsorProps {
  sponsors: SponsorType[];
}

const Sponsor: React.FC<SponsorProps> = ({ sponsors }) => {
  // Organize sponsors by tier
  const mainSponsors = sponsors.filter((s) =>
    ["eecs", "besnx", "coe", "cobi", "firstsolar"].some((name) =>
      s.src?.includes(name),
    ),
  );

  const intermediateSponsors = sponsors.filter(
    (s) =>
      ["codeecho", "Nysus", "impelix"].some((name) => s.src?.includes(name)) ||
      s.icon === "aws",
  );

  const mainInKindSponsors = sponsors.filter((s) =>
    ["rgp", "parkut", "actual"].some((name) => s.src?.includes(name)),
  );

  const lessImportantSponsors = sponsors.filter((s) =>
    ["fai", "anthropic", "purebutton"].some((name) => s.src?.includes(name)),
  );

  // Duplicate sponsors for seamless infinite scroll - more duplicates for smaller arrays
  const duplicateArray = (arr: SponsorType[]) => {
    let minDuplicates = 4;
    // For arrays with fewer items, duplicate more to fill the space
    if (arr.length <= 3) minDuplicates = 6;

    return Array.from({ length: minDuplicates }, () => arr).flat();
  };

  return (
    <div>
      <section
        id="sponsor"
        className="relative text-white py-8 md:py-10 px-4 sm:px-5 md:px-10 overflow-hidden"
      >
        <div className="relative foreground-safe-content mx-auto">
          {/* Sponsors Carousel Section */}
          <div id="sponsors" className="animate-fade-scale">
            <div className="text-center mb-8 md:mb-12">
              <h3
                className={`${terminal.className} heading-lg gradient-text mb-6 uppercase tracking-wider`}
              >
                Sponsors
              </h3>
              <div className="w-24 h-1 bg-gradient-to-r from-rh-yellow to-rh-orange mx-auto mb-6 rounded-full"></div>

              {/* Sponsorship CTA - Minimalistic Text Block */}
              <div className="px-4">
                <p className="text-rh-white/80 text-sm md:text-base max-w-2xl mx-auto">
                  Interested in partnering with us?{" "}
                  <Link
                    href="/documents/rh27-sponsorship-packet.pdf"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-rh-yellow hover:text-rh-orange transition-colors duration-300 underline decoration-rh-yellow/50 hover:decoration-rh-orange underline-offset-4 font-medium"
                  >
                    View our sponsorship opportunities
                  </Link>{" "}
                  or{" "}
                  <Link
                    href="mailto:rockethacks@utoledo.edu?subject=Sponsorship Inquiry - RocketHacks 2027"
                    className="text-rh-yellow hover:text-rh-orange transition-colors duration-300 underline decoration-rh-yellow/50 hover:decoration-rh-orange underline-offset-4 font-medium"
                  >
                    contact us
                  </Link>{" "}
                  to learn more.
                </p>
              </div>
            </div>

            <div className="space-y-3 sm:space-y-8 overflow-hidden">
              {/* Row 1: Main Sponsors - Left to Right */}
              <div className="group relative">
                <div className="flex w-max gap-3 pr-3 sm:gap-8 sm:pr-8 animate-scroll-left group-hover:pause-animation" style={{ animationDuration: "96s" }}>
                  {duplicateArray(mainSponsors).map((sponsor, index) => (
                    <Link
                      key={`main-${index}`}
                      href={sponsor.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-shrink-0"
                    >
                      <div className="glass-card p-4 h-24 w-40 sm:p-8 sm:h-40 sm:w-64 flex items-center justify-center hover:border-rh-yellow/50 transition-all duration-300 hover:scale-105 rounded-xl bg-rh-navy-light/30">
                        {sponsor.type === "image" && sponsor.src ? (
                          <Image
                            src={sponsor.src}
                            alt={sponsor.alt}
                            width={200}
                            height={100}
                            className="object-contain max-w-full max-h-full w-auto h-auto transition-all duration-300 hover:brightness-110"
                          />
                        ) : sponsor.type === "icon" &&
                          sponsor.icon === "github" ? (
                          <DiGithubFull className="h-12 w-12 sm:h-20 sm:w-20 text-rh-white transition-all duration-300 hover:scale-110" />
                        ) : null}
                      </div>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Row 2: Intermediate Sponsors - Right to Left */}
              <div className="group relative">
                <div className="flex w-max gap-3 pr-3 sm:gap-6 sm:pr-6 animate-scroll-right group-hover:pause-animation" style={{ animationDuration: "66s" }}>
                  {duplicateArray(intermediateSponsors).map(
                    (sponsor, index) => (
                      <Link
                        key={`intermediate-${index}`}
                        href={sponsor.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-shrink-0"
                      >
                        <div className="glass-card p-4 h-20 w-36 sm:p-6 sm:h-32 sm:w-56 flex items-center justify-center hover:border-rh-yellow/50 transition-all duration-300 hover:scale-105 rounded-xl bg-rh-navy-light/30">
                          {sponsor.type === "image" && sponsor.src ? (
                            <Image
                              src={sponsor.src}
                              alt={sponsor.alt}
                              width={180}
                              height={90}
                              className="object-contain max-w-full max-h-full w-auto h-auto transition-all duration-300 hover:brightness-110"
                            />
                          ) : sponsor.type === "icon" &&
                            sponsor.icon === "aws" ? (
                            <FaAws className="h-10 w-10 sm:h-16 sm:w-16 text-rh-white transition-all duration-300 hover:scale-110" />
                          ) : null}
                        </div>
                      </Link>
                    ),
                  )}
                </div>
              </div>

              {/* Row 3: Main In-Kind Sponsors - Left to Right */}
              <div className="group relative">
                <div className="flex w-max gap-3 pr-3 sm:gap-6 sm:pr-6 animate-scroll-left group-hover:pause-animation" style={{ animationDuration: "65s" }}>
                  {duplicateArray(mainInKindSponsors).map((sponsor, index) => (
                    <Link
                      key={`inkind-${index}`}
                      href={sponsor.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-shrink-0"
                    >
                      <div className="glass-card p-3 h-20 w-32 sm:p-4 sm:h-28 sm:w-48 flex items-center justify-center hover:border-rh-yellow/50 transition-all duration-300 hover:scale-105 rounded-xl bg-rh-navy-light/30">
                        <Image
                          src={sponsor.src!}
                          alt={sponsor.alt}
                          width={160}
                          height={80}
                          className="object-contain max-w-full max-h-full w-auto h-auto transition-all duration-300 hover:brightness-110"
                        />
                      </div>
                    </Link>
                  ))}
                </div>
              </div>

              {/* Row 4: Less Important Sponsors - Right to Left */}
              <div className="group relative">
                <div className="flex w-max gap-3 pr-3 sm:gap-5 sm:pr-5 animate-scroll-right group-hover:pause-animation" style={{ animationDuration: "54s" }}>
                  {duplicateArray(lessImportantSponsors).map(
                    (sponsor, index) => (
                      <Link
                        key={`less-${index}`}
                        href={sponsor.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-shrink-0"
                      >
                        <div className="glass-card p-3 h-16 w-28 sm:h-24 sm:w-40 flex items-center justify-center hover:border-rh-yellow/50 transition-all duration-300 hover:scale-105 rounded-xl bg-rh-navy-light/30">
                          <Image
                            src={sponsor.src!}
                            alt={sponsor.alt}
                            width={130}
                            height={65}
                            className="object-contain max-w-full max-h-full w-auto h-auto transition-all duration-300 hover:brightness-110"
                          />
                        </div>
                      </Link>
                    ),
                  )}
                </div>
              </div>
            </div>
          </div>

          <style jsx>{`
            @keyframes scroll-left {
              0% {
                transform: translateX(0);
              }
              100% {
                transform: translateX(-50%);
              }
            }

            @keyframes scroll-right {
              0% {
                transform: translateX(-50%);
              }
              100% {
                transform: translateX(0);
              }
            }

            .animate-scroll-left {
              animation: scroll-left 50s linear infinite;
              will-change: transform;
            }

            .animate-scroll-right {
              animation: scroll-right 50s linear infinite;
              will-change: transform;
            }

            .pause-animation {
              animation-play-state: paused !important;
            }

            /* GPU acceleration for smooth animations */
            .animate-scroll-left,
            .animate-scroll-right {
              transform: translateZ(0);
              backface-visibility: hidden;
              perspective: 1000px;
            }
          `}</style>

          {/* If no sponsors, show fallback */}
          {sponsors.length === 0 && (
            <div className="text-center py-16">
              <GlassCard className="max-w-2xl mx-auto p-12">
                <AnimatedIcon
                  icon={<FaRocket size={48} />}
                  size="xl"
                  color="yellow"
                  animation="float"
                  className="mx-auto mb-6"
                />
                <h3
                  className={`${terminal.className} text-2xl text-rh-yellow mb-4`}
                >
                  Sponsors Coming Soon
                </h3>
                <p className="text-rh-white/80 mb-6">
                  We&apos;re actively working with amazing companies and
                  organizations to make RocketHacks 2027 extraordinary.
                </p>
                <Link
                  href="/documents/sponsorship-packet.pdf"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ModernButton variant="primary">
                    Become Our First Sponsor
                  </ModernButton>
                </Link>
              </GlassCard>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

export default Sponsor;
