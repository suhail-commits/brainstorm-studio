"use client";

import { motion } from "framer-motion";
import dynamic from "next/dynamic";
import Image from "next/image";
import TechText from "@/components/react-bits/TechText";
import BlurText from "@/components/react-bits/BlurText";
import { DURATION, EASE, usePrefersReducedMotion } from "@/lib/landing/motion";

const DitherVeil = dynamic(() => import("@/components/react-bits/DitherVeil"), { ssr: false });
const TAGLINE = "Know your market before you build.";
const TAGLINE_CLASS = "mt-4 max-w-[24ch] text-[clamp(1.75rem,3vw,2.75rem)] leading-tight tracking-[-0.025em] text-balance";

/** The product name leads; a short promise explains the studio. */
export function Hero() {
  const reduced = usePrefersReducedMotion();
  const wordmark = {
    fontSize: 240,
    fontWeight: 600,
    letterSpacing: -0.055,
    align: "left",
    accentColor: "#404040",
    hoverColors: ["#315f73", "#69d9d9", "#a695dc", "#df65a8", "#e9a26d", "#4da79d"],
    sweep: false,
    labels: false,
    draggable: !reduced,
    clickKick: !reduced,
    selection: !reduced,
    intro: reduced ? "none" : "assemble",
    introDuration: 1.6,
  };
  const rise = (delay: number) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 18, filter: "blur(6px)" },
          animate: { opacity: 1, y: 0, filter: "blur(0px)" },
          transition: { duration: DURATION.reveal, ease: EASE.outExpo, delay },
        };

  return (
    <section
      id="top"
      className="relative flex min-h-[94svh] flex-col justify-center overflow-hidden py-20 lg:py-28"
    >
      <div className="relative mx-auto grid w-full max-w-[90rem] items-center gap-x-12 gap-y-14 px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:px-10 min-[1412px]:grid-cols-[minmax(0,56rem)_minmax(0,1fr)]">
        <div className="relative z-10 min-w-0">
          <h1
            aria-label="Brainstorm Studio"
            className="mt-4 -ml-[5.55%] w-[111.11%] leading-none font-semibold tracking-[-0.055em]"
          >
            <TechText
              {...wordmark}
              text="Brainstorm"
              style={{
                height: "clamp(6rem, 13vw, 12rem)",
                fontSize: "clamp(3.25rem, 9vw, 8.5rem)",
              }}
            />
            <TechText
              {...wordmark}
              text="Studio"
              style={{
                width: "58%",
                height: "clamp(6rem, 13vw, 12rem)",
                marginTop: "clamp(-3rem, -3vw, -1.5rem)",
                marginLeft: "2.1%",
                fontSize: "clamp(3.25rem, 9vw, 8.5rem)",
              }}
            />
          </h1>

          {reduced ? (
            <p className={TAGLINE_CLASS}>{TAGLINE}</p>
          ) : (
            <BlurText
              text={TAGLINE}
              className={TAGLINE_CLASS}
              animateBy="words"
              direction="top"
              trigger="load"
              delay={100}
              stepDuration={0.32}
              blur={10}
              distance={24}
            />
          )}

        </div>

        <motion.div
          {...rise(0.22)}
          aria-hidden="true"
          className="relative mx-auto aspect-[4/5] w-full min-w-0 max-w-[30rem] lg:max-h-[38rem]"
        >
          <div className="absolute -inset-[8%] lg:-inset-[20%]">
            <Image
              src="/images/studio-veil.jpg"
              alt=""
              fill
              priority
              sizes="(min-width: 1024px) 560px, (min-width: 640px) 557px, 116vw"
              className="object-contain opacity-70 mix-blend-multiply grayscale invert"
            />
            <DitherVeil
              src="/images/studio-veil.jpg"
              fit="contain"
              pattern="floyd"
              pixelSize={2}
              levels={3}
              inkColor="#ffffff"
              paperColor="#111111"
              rimColor="#404040"
              contrast={1.1}
              revealRadius={120}
              softness={0.7}
              linger={0.8}
              wander={false}
              clickBurst={!reduced}
              style={{ position: "absolute", inset: 0 }}
            />
          </div>
        </motion.div>
      </div>
    </section>
  );
}
