"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight, Play } from "lucide-react";
import { SceneArtwork } from "@/components/home/SceneArtwork";
import type { HeroCarouselScene } from "./HeroSceneCarousel";

interface EnhancedHeroCarouselProps {
  scenes: HeroCarouselScene[];
  label?: string;
  intervalMs?: number;
}

// Floating particle - SANATA Brand: Desert accent
function Particle({
  x,
  y,
  size,
  duration,
  delay,
}: {
  x: number;
  y: number;
  size: number;
  duration: number;
  delay: number;
}) {
  return (
    <motion.div
      className="absolute rounded-full bg-desert-400/30"
      style={{
        left: `${x}%`,
        top: `${y}%`,
        width: size,
        height: size,
      }}
      animate={{
        y: [0, -30, 0],
        opacity: [0.3, 0.6, 0.3],
        scale: [1, 1.2, 1],
      }}
      transition={{
        duration,
        repeat: Infinity,
        delay,
        ease: "easeInOut",
      }}
    />
  );
}

// Animated building bars - SANATA Brand: Desert accent
function BuildingBars() {
  return (
    <div className="absolute inset-0 flex items-end justify-center gap-3 px-8">
      {[65, 95, 120, 85, 140, 100, 75, 110, 90, 130, 80, 105].map((height, index) => (
        <motion.div
          key={index}
          className="w-6 rounded-t-lg border border-desert-400/20 bg-gradient-to-b from-desert-200/20 via-desert-300/15 to-desert-500/30"
          initial={{ height: 0 }}
          animate={{ height: `${height}px` }}
          transition={{
            duration: 1.2,
            delay: index * 0.08,
            ease: [0.22, 1, 0.36, 1],
          }}
        />
      ))}
    </div>
  );
}

// Animated circuit lines - SANATA Brand: Desert accent
function CircuitLines() {
  return (
    <svg className="absolute inset-0 h-full w-full opacity-20">
      <motion.path
        d="M0,50 Q100,20 200,50 T400,50 T600,50"
        stroke="rgba(201,173,130,0.4)"
        strokeWidth="1"
        fill="none"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 2, repeat: Infinity, repeatType: "reverse" }}
      />
      <motion.path
        d="M0,150 Q150,120 300,150 T600,150"
        stroke="rgba(201,173,130,0.3)"
        strokeWidth="1"
        fill="none"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 2.5, repeat: Infinity, repeatType: "reverse", delay: 0.5 }}
      />
      <motion.path
        d="M0,250 Q80,220 160,250 T320,250 T480,250"
        stroke="rgba(201,173,130,0.2)"
        strokeWidth="1"
        fill="none"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 3, repeat: Infinity, repeatType: "reverse", delay: 1 }}
      />
    </svg>
  );
}

export function EnhancedHeroCarousel({
  scenes,
  label = "Live 4D Carousel",
  intervalMs = 4500,
}: EnhancedHeroCarouselProps) {
  const [current, setCurrent] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [particles, setParticles] = useState<
    Array<{ x: number; y: number; size: number; duration: number; delay: number }>
  >([]);
  const [reduceMotion, setReduceMotion] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Gerak otomatis (partikel, pergantian slide, crossfade foto) adalah
  // gerakan yang tidak diminta pengunjung, jadi dimatikan saat sistem
  // meminta gerakan seminimal mungkin — sama seperti `HeroSceneCarousel`.
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // Generate particles on mount
  useEffect(() => {
    const newParticles = Array.from({ length: 20 }).map(() => ({
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: Math.random() * 4 + 2,
      duration: Math.random() * 4 + 3,
      delay: Math.random() * 5,
    }));
    // Penulisan state lewat microtask supaya tidak menyebabkan cascading
    // render di body effect.
    queueMicrotask(() => {
      setParticles(newParticles);
    });
  }, []);

  // Auto-advance
  useEffect(() => {
    if (!isPlaying || isHovered || reduceMotion) return;
    const timer = setInterval(() => {
      setCurrent((prev) => (prev + 1) % scenes.length);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isPlaying, isHovered, reduceMotion, scenes.length, intervalMs]);

  const prev = useCallback(() => {
    setCurrent((prev) => (prev - 1 + scenes.length) % scenes.length);
  }, [scenes.length]);

  const next = useCallback(() => {
    setCurrent((prev) => (prev + 1) % scenes.length);
  }, [scenes.length]);

  // Menghapus slide dari admin bisa membuat indeks aktif melewati batas.
  const safeCurrent = current < scenes.length ? current : 0;
  const scene = scenes[safeCurrent] ?? scenes[0];
  const hasPhoto = Boolean(scene?.imageUrl);

  return (
    <div
      ref={containerRef}
      /* SANATA Brand: Desert Charcoal container */
      className="relative h-[480px] overflow-hidden rounded-[2rem] border border-white/10 bg-[var(--public-surface-3)]/80"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/*
       * Latar foto — berasal dari koleksi `home_hero_scenes` di admin CMS.
       *
       * Bila admin belum mengunggah foto untuk scene itu, layer ini jatuh ke
       * ilustrasi SVG lokal (`SceneArtwork`) sesuai varian scene, sehingga
       * carousel tidak pernah tampil kosong.
       *
       * `AnimatePresence` memakai mode default (sinkron) supaya slide lama
       * dan baru saling tumpang tindih saat pergantian — tidak ada jeda
       * kosong di tengah animasi.
       */}
      {/*
        * `initial={{ opacity: 1 }}` (bukan 0) supaya slide yang baru masuk
        * langsung terlihat. Kalau opacity mulai dari 0, foto baru hanya
        * muncul setelah requestAnimationFrame berjalan — pada tab yang
        * tidak aktif (mis. browser di latar) frame itu tidak pernah datang,
        * sehingga panel hero tampil kosong. Slide lama tetap memudar keluar
        * di atas foto baru.
        */}
      <AnimatePresence initial={false}>
        <motion.div
          key={safeCurrent}
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
          className="absolute inset-0"
        >
          {scene?.imageUrl ? (
            <Image
              src={scene.imageUrl}
              alt={scene.title}
              fill
              priority={safeCurrent === 0}
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="object-cover"
            />
          ) : (
            <SceneArtwork
              variant={scene?.variant ?? "tower"}
              className="absolute inset-0 h-full w-full opacity-80"
            />
          )}
        </motion.div>
      </AnimatePresence>

      {/*
       * Scrim di atas foto — menjaga rasio kontras teks di atas foto yang
       *ombrangnya tidak bisa dikendalikan. Tanpa ini, teks putih di atas
       * foto terang bisa turun di bawah ambang WCAG AA.
       */}
      {hasPhoto && (
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(3,7,18,0.30),rgba(3,7,18,0.88))]" />
      )}

      {/* Particles */}
      <div className="absolute inset-0 overflow-hidden">
        {particles.map((p, i) => (
          <Particle key={i} {...p} />
        ))}
      </div>

      {/* Circuit lines */}
      <CircuitLines />

      {/* Background gradient */}
      <div
        className={`absolute inset-0 bg-gradient-to-br ${scene.accentClass} ${
          hasPhoto ? "opacity-40" : ""
        }`}
      />

      {/* Content */}
      {/*
        * `initial={false}` agar isi panel (judul, subjudul, tautan) langsung
        * tampil tanpa bergantung pada requestAnimationFrame — pada tab yang
        * tidak aktif frame itu bisa tidak pernah datang dan teks jadi tak
        * terbaca. Slide lama tetap memudar keluar sebelum yang baru masuk.
        */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={safeCurrent}
          initial={{ opacity: 1, y: 0 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ duration: 0.5 }}
          className="absolute inset-0 flex flex-col justify-end p-6"
        >
          {/* Label - SANATA Brand: Desert accent */}
          <div className="absolute left-5 top-5 flex items-center gap-2">
            <span className="flex h-2 w-2 items-center justify-center">
              <span className="absolute h-2 w-2 animate-ping rounded-full bg-desert-400 opacity-75" />
              <span className="relative h-2 w-2 rounded-full bg-desert-400" />
            </span>
            <span className="rounded-full border border-desert-400/30 bg-desert-400/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-desert-200 backdrop-blur-xl">
              {label}
            </span>
          </div>

          {/*
           * Visualisasi buildings — hanya saat belum ada foto. Kalau foto CMS
           * sudah terpasang, foto itu yang jadi visuals; grafik batang di atas
           * foto hanya menutupi subjeknya.
           */}
          {!hasPhoto && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="relative h-64 w-full">
                <BuildingBars />
                {/* Reflection - SANATA Brand: Desert accent */}
                <div className="absolute -bottom-4 left-0 right-0 h-16 rounded-b-full bg-gradient-to-t from-desert-400/10 to-transparent blur-xl" />
              </div>
            </div>
          )}

          {/* Text content */}
          <div className="relative z-10">
            <h3 className="text-xl font-semibold uppercase tracking-[0.1em] text-white">
              {scene.title}
            </h3>
            {/* SANATA Brand: Charcoal text */}
            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-charcoal-200">
              {scene.subtitle}
            </p>
            {scene.href && (
              <Link
                href={scene.href}
                className="mt-4 inline-flex items-center gap-2 rounded-full border border-desert-400/40 bg-desert-400/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-desert-200 transition hover:bg-desert-400/20"
              >
                Explore <ArrowRight size={14} />
              </Link>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Navigation */}
      <div className="absolute bottom-4 right-4 flex items-center gap-2">
        <button
          onClick={prev}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
        >
          <ChevronLeft size={16} />
        </button>
        <div className="flex items-center gap-1.5">
          {scenes.map((_, index) => (
            <button
              key={index}
              onClick={() => setCurrent(index)}
              className={`h-2 rounded-full transition-all ${
                index === safeCurrent
                  ? "w-6 bg-desert-400"
                  : "w-2 bg-white/30 hover:bg-white/50"
              }`}
            />
          ))}
        </div>
        <button
          onClick={next}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
        >
          <ChevronRight size={16} />
        </button>
        <button
          onClick={() => setIsPlaying(!isPlaying)}
          className="ml-2 flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
        >
          {isPlaying ? (
            <div className="h-3 w-3 rounded-sm bg-white" />
          ) : (
            <Play size={14} className="ml-0.5" />
          )}
        </button>
      </div>

      {/* Progress bar - SANATA Brand: Desert accent */}
      <motion.div
        className="absolute bottom-0 left-0 h-0.5 bg-desert-400"
        initial={{ width: "0%" }}
        animate={{ width: "100%" }}
        key={`progress-${safeCurrent}`}
        transition={{
          duration: intervalMs / 1000,
          ease: "linear",
        }}
        style={{ display: isPlaying && !isHovered ? "block" : "none" }}
      />
    </div>
  );
}
