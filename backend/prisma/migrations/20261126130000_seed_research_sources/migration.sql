-- Migration: seed sumber default untuk riset topik konstruksi.
--
-- LATAR BELAKANG
-- Instalasi baru hanya punya dua sumber bawaan (Bing News + Mastodon
-- #bangunrumah) yang di-hardcode di service. Tanpa sumber terkonfigurasi,
-- modul ini rapuh: begitu satu sumber mati, hasil riset menyusut drastis
-- dan tidak ada sumber cadangan.
--
-- Daftar di bawah sudah diverifikasi hidup saat probe. Seed-nya idempoten
-- (ON CONFLICT DO NOTHING) dan memakai id deterministik, jadi migrasi
-- bisa diulang tanpa menghasilkan duplikat.
--
-- Admin tetap bisa menonaktifkan atau menghapus sumber ini.

-- ------------------------------------------------------------------
-- 3) Sumber default
-- ------------------------------------------------------------------
--
-- Daftar sumber ini sudah diverifikasi hidup saat probe. Seed-nya
-- idempoten (ON CONFLICT DO NOTHING) supaya instalasi baru langsung punya
-- sumber cadangan — kalau salah satu mati, sumber lain masih jalan.
--
-- ID dibuat deterministik agar migrasi bisa diulang tanpa duplikat.

INSERT INTO "ResearchSource" ("id", "kind", "name", "identifier", "isEnabled", "createdAt", "updatedAt")
VALUES
    ('seed_telegram_sudutsipil',        'TELEGRAM_CHANNEL', 'Sudutsipil',              'sudutsipil',              true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_telegram_komunitask3id',     'TELEGRAM_CHANNEL', 'Komunitas K3 ID',         'komunitask3id',           true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_telegram_rumahsimple',      'TELEGRAM_CHANNEL', 'Rumah Simple',            'rumahsimple',             true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_telegram_zamilconsulting',  'TELEGRAM_CHANNEL', 'Zamil Consulting Center',  'zamilconsultingcenter',   true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_rss_bangunrumah',           'RSS_FEED',         'BangunRumah.com',         'https://www.bangunrumah.com/feed/',   true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_rss_griyaonline',           'RSS_FEED',         'GriyaOnline.com',         'https://griyaonline.com/sitemap.rss',   true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_rss_99co',                 'RSS_FEED',         '99.co Blog',              'https://www.99.co/blog/feed/',         true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_youtube_didiksubi',         'YOUTUBE_CHANNEL',  'Didik Subi',             'didiksubi',               true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_youtube_sudutsipil',        'YOUTUBE_CHANNEL',  'Sudutsipil (YouTube)',   'sudutsipil',              true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_youtube_rizkiabadi',        'YOUTUBE_CHANNEL',  'Rizki Abadi',            'rizkiabadi',              true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_youtube_ndesohouse',        'YOUTUBE_CHANNEL',  'Ndeso House',            'NdesoHouse',              true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_youtube_arsigriya',         'YOUTUBE_CHANNEL',  'Arsigriya',              'arsigriya',               true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_mastodon_bangunrumah',      'MASTODON_TAG',     'Mastodon #bangunrumah',  'bangunrumah',             true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_mastodon_konstruksi',       'MASTODON_TAG',     'Mastodon #konstruksi',   'konstruksi',              true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('seed_mastodon_arsitektur',       'MASTODON_TAG',     'Mastodon #arsitektur',   'arsitektur',              true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("kind", "identifier") DO NOTHING;
