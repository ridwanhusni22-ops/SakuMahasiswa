# SakuMahasiswa

Aplikasi web pengelolaan keuangan pribadi untuk mahasiswa. Website statis (HTML, CSS, JavaScript) yang terhubung langsung ke database online **Supabase** (PostgreSQL + autentikasi). Keamanan data dijaga oleh Row Level Security (RLS): setiap pengguna hanya bisa melihat datanya sendiri.

## Isi project

| File | Fungsi |
|---|---|
| `index.html` | Tampilan dan struktur halaman |
| `app.js` | Logika aplikasi dan koneksi ke Supabase |
| `config.js` | Tempat mengisi URL dan anon key Supabase |
| `supabase/schema.sql` | SQL pembuat semua tabel, relasi, dan RLS |

Fitur: registrasi/login/logout, pencatatan transaksi (tambah dan hapus), anggaran per kategori (peringatan 75%, 90%, 100%), target tabungan dengan riwayat setoran, SakuStreak (streak, XP, level, Streak Freeze, badge), misi harian, dan Saku AI (berbasis aturan, bukan model AI sungguhan).

## Mode demo (tanpa database)

Jika `config.js` masih kosong, aplikasi tetap bisa dibuka dan dicoba dalam **mode demo**. Muncul banner kuning, tanpa login, dan data hanya ada di memori sementara (hilang saat halaman di-refresh). Ini hanya untuk melihat tampilan sebelum database siap.

## Langkah 1: Jalankan di komputer

Dari folder project, pilih salah satu:

```
python3 -m http.server 8000
```
atau
```
npx serve .
```

Lalu buka `http://localhost:8000`.

## Langkah 2: Buat database Supabase

1. Buka https://supabase.com, daftar, lalu klik **New project**.
2. Isi nama project (misalnya `sakumahasiswa`), buat database password (simpan baik-baik), pilih region terdekat (misalnya Singapore), lalu klik **Create**. Tunggu beberapa menit sampai siap.

## Langkah 3: Jalankan SQL

1. Di dashboard Supabase buka **SQL Editor** > **New query**.
2. Salin seluruh isi `supabase/schema.sql`, tempel, lalu klik **Run**.
3. Buka **Table Editor**. Tabel `profiles`, `transactions`, `budgets`, `savings_goals`, `savings_contributions`, dan `mission_claims` harus sudah muncul.

Jalankan file ini sekali saja pada project baru. Jika error "already exists", berarti sudah pernah dijalankan.

## Langkah 4: Hubungkan aplikasi ke database

1. Di Supabase buka **Project Settings** > **API** (nama menu bisa sedikit berbeda).
2. Salin **Project URL** dan **anon public key**.
3. Isi `config.js`:

```js
window.SAKU_CONFIG = {
  supabaseUrl: "https://xxxx.supabase.co",
  supabaseAnonKey: "eyJ..."
};
```

**Penting:** hanya gunakan *anon public key*. Jangan pernah menaruh `service_role key` di project ini, karena key itu melewati semua aturan keamanan. Anon key memang dirancang publik; data tetap aman karena RLS.

4. Untuk pengujian/demo UAS, matikan konfirmasi email agar pendaftaran langsung bisa masuk: **Authentication** > **Providers** (atau **Sign In / Providers**) > **Email** > nonaktifkan **Confirm email**. Jika tetap aktif, pengguna harus klik link di email dulu sebelum login.

## Langkah 5: Uji koneksi

1. Muat ulang `http://localhost:8000`. Banner mode demo harus hilang dan halaman Masuk/Daftar muncul.
2. Daftar dengan nama, email, dan password (minimal 6 karakter).
3. Catat satu transaksi, buat satu target tabungan, dan atur satu anggaran.
4. Di Supabase **Table Editor**, buka tabel `transactions`. Data yang barusan dicatat harus ada di sana.
5. Refresh halaman atau keluar lalu masuk lagi. Data harus tetap ada.
6. Uji keamanan: daftar akun kedua di jendela lain/incognito. Akun kedua tidak boleh melihat transaksi akun pertama.

Jika tidak berhasil, buka Developer Tools browser (F12) > tab **Console** dan baca pesan errornya. Penyebab paling umum: URL/key salah salin, SQL belum dijalankan, atau konfirmasi email masih aktif.

## Langkah 6: Deploy

Karena ini website statis, tidak perlu proses build.

**Vercel:** buka https://vercel.com > **Add New Project**, unggah folder ini (atau hubungkan repository GitHub), pilih **Framework Preset: Other**, kosongkan Build Command dan Output Directory, lalu **Deploy**.

Setelah mendapat URL (misalnya `https://sakumahasiswa.vercel.app`), tambahkan ke Supabase di **Authentication** > **URL Configuration** > **Site URL** agar login dan konfirmasi email mengarah ke website yang benar.

Alternatif lain: Netlify atau Cloudflare Pages dengan cara serupa.

## Batasan saat ini

- Koneksi bank/e-wallet, notifikasi, dan riwayat anggaran per bulan belum dibuat.
- Transaksi hanya bisa ditambah dan dihapus, belum bisa diedit; belum ada filter dan grafik.
- Saku AI memakai aturan sederhana, belum terhubung ke model AI. Untuk menambahkannya, buat fungsi server-side (misalnya Supabase Edge Function) yang menyimpan API key sebagai secret, jangan di `config.js`.
- Validasi dilakukan di browser dan oleh constraint database; belum ada validasi server tambahan.
- SakuMahasiswa hanya mencatat dan menganalisis. Aplikasi tidak menyimpan dana, mentransfer uang, atau memproses pembayaran.
