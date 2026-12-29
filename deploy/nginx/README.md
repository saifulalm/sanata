# Preview Dev Sanata di Hermes (nginx multi-project)
#
# Preview dev memakai IP server dev + port yang diizinkan firewall inbound.
# Wildcard DNS domain utama (`*.saiful-dev.my.id`) TIDAK dipakai karena
# menunjuk ke IP server yang berbeda, dan sertifikat SSL-nya tak mencakup
# host preview ini.
#
# PASANG
#   sudo cp deploy/nginx/sanata-dev.conf /etc/nginx/sites-available/sanata-dev
#   sudo ln -sf /etc/nginx/sites-available/sanata-dev /etc/nginx/sites-enabled/sanata-dev
#   sudo nginx -t && sudo systemctl reload nginx
#
# ENV FRONTEND (frontend-next/.env.local)
#   NEXT_PUBLIC_API_URL="http://<IP_SERVER_DEV>:8880/api"
#   NEXT_PUBLIC_APP_URL="http://<IP_SERVER_DEV>:8880"
#   NEXT_PUBLIC_SITE_URL="http://<IP_SERVER_DEV>:8880"
#
# ENV BACKEND (backend/.env)
#   CLIENT_URL="http://<IP_SERVER_DEV>:8880"
#   ADDITIONAL_CLIENT_URLS="http://localhost:5001,http://localhost:3000"
#
# CATATAN PENTING
#   - Prefix path TIDAK dipakai. Next.js tak perlu `basePath` (risiko breakage
#     pada asset & route dinamis), dan origin preview = origin API sehingga
#     request browser ke /api, /uploads, dan /socket.io menjadi same-origin.
#   - `POST /api/auth/refresh` HARUS dilayani Next.js, bukan backend. Route
#     Handler itu satu-satunya tempat di sisi server yang boleh menulis cookie
#     httpOnly untuk permintaan browser. Kalau diteruskan ke Express, cookie
#     sesi tak pernah terpasang di browser → panel admin selalu terlempar ke
#     halaman login.
#   - Pemanggilan API DARI SISI SERVER (Server Component, Route Handler, Proxy)
#     memakai `API_INTERNAL_URL` (default http://127.0.0.1:5000/api), bukan
#     NEXT_PUBLIC_API_URL. Kalau yang dipakai origin preview, Route Handler
#     `/api/auth/refresh` akan memanggil dirinya sendiri → rekursi tak
#     berujung dan respons tak pernah sampai ke browser.
