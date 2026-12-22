# Aşkın — 23 Aralık Doğum Günü Sayfası Kullanım Rehberi

Bu proje **hiçbir ek paket/kurulum gerektirmeden** yalnızca Node.js ile çalışır.

## 1. Fotoğraf, Video ve Şarkıları Ekleme

Dosyalarını doğrudan aşağıdaki klasörlere sürükleyip bırakman yeterli:

- **Fotoğraflar:** `assets/photos/` (`.jpg`, `.jpeg`, `.png`, `.webp`, `.gif`)
- **Videolar:** `assets/videos/` (`.mp4`, `.mov`, `.webm`, `.m4v` — telefon uyumluluğu için `.mp4` önerilir)
- **Şarkılar:** `assets/audio/` (`.mp3`, `.m4a`, `.wav`, `.ogg`, `.aac`)

### Tarih sırasına göre dizmek için
Dosya adlarının başına tarih koyabilirsin:
- `2025-10-12_ilk-gun.jpg`
- `2025-11-03_kahve.mp4`
- `2026-02-14_park.jpg`

Sayfa tarihleri otomatik algılar, Polaroid altına zarif el yazısıyla ekler ve **kronolojik** olarak sıralar. İstersen dosya adını değiştirmeden `config.json` içindeki `"mediaDates"` bölümüne de tarih yazabilirsin:
```json
"mediaDates": {
  "IMG_1234.jpg": "12 Ekim 2025"
}
```

### Şarkı başlıklarını düzenlemek için
`assets/audio/` içine `01_sarki-adi.mp3`, `02_ikinci-sarki.mp3` gibi ekleyebilir veya `config.json` içindeki `"audio.titles"` kısmında özel isimler verebilirsin.

---

## 2. 10 Soruyu Düzenleme

Tüm ayarlar tek dosyadadır: **`config.json`**

Her soru iki türden biri olabilir:
- `"type": "locked"` → Belirli bir cevabı yazınca kilit açılır (`"answers"` dizisine kabul edilecek yazımları ekleyebilirsin; büyük/küçük harf ve Türkçe karakter farkları otomatik tolere edilir). Yanlış denemeden sonra `"hint"` ipucu gösterilir.
- `"type": "open"` → Serbest duygusal soru; ne yazarsa kaydedilir ve sonraki bölüm açılır.

> **Not:** `config.json` dosyasını kaydettiğin anda sunucuyu yeniden başlatmana gerek kalmadan değişiklikler aktif olur.

---

## 3. Güvenlik / Yönetici Şifresi

`config.json` içindeki `"adminKey"` değerini **yayınlamadan önce** sadece senin bildiğin güçlü bir şifreyle değiştir (ör. `"adminKey": "cok-ozel-bir-sifre"`).

---

## 4. Başlatma ve Şimdiden Test Etme

1. `BASLAT.command` dosyasına çift tıkla (veya terminalde `node server.js` çalıştır).
2. Terminalde şu adresler görünecek:
   - **Normal adres:** `http://localhost:3000` (23 Aralık öncesi geri sayım, 23 Aralık 00:00–23:59 açık, sonrasında kapalı ekranı gösterir)
   - **Hemen önizleme (test):** `http://localhost:3000/?preview=<adminKey>`
   - **Cevap Paneli:** `http://localhost:3000/admin`
3. Testin bittiğinde `/admin` sayfasındaki **Temizle** butonuyla deneme cevaplarını silebilirsin.

---

## 5. Cevapları Nerede Göreceksin?

- **Tarayıcıdan canlı:** `https://domainin.com/admin` (her 10 saniyede bir otomatik güncellenir)
- **Bilgisayarında dosya olarak:**
  - `data/answers.json`
  - `data/answers.csv` (Excel'de Türkçe karakterlerle sorunsuz açılır)

---

## 6. 23 Aralık'ta Kendi Domaininde 24 Saat Yayınlama

Bilgisayarını 23 Aralık boyunca uyanık tutmak için terminalde şu komutu çalıştırabilirsin:
```bash
caffeinate -dimsu
```

Domain adresini bu bilgisayardaki `http://localhost:3000` sunucusuna yönlendirmenin en temiz yolu **Cloudflare Tunnel** (`cloudflared`) veya kendi reverse proxy/port yönlendirme kurulumundur. HTTPS üzerinden yayınladığında iPhone/Android tarayıcılarında ses, video ve çerezler en sorunsuz şekilde çalışır.

23 Aralık **23:59:59 (Türkiye saati)** olduğunda sunucu otomatik olarak kapanma ekranına geçer ve medya/API erişimini kilitler (HTTP `410`). İstersen gece yarısından sonra `server.js` sürecini de kapatabilirsin.

