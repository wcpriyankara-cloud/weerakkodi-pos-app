'use client';

import React from 'react';
import Link from 'next/link';

export default function DownloadAppPage() {
  // 🔗 GitHub Release එකේ ඇති .exe Direct Download Link එක:
  const DOWNLOAD_URL = "https://github.com/wcpriyankara-cloud/weerakkodi-pos-app/releases/download/v1.0.0/Weerakkodi.POS.Setup.1.0.0.exe"; 
  const WHATSAPP_RAW = "94787666999";
  const WHATSAPP_DISPLAY = "+94 78 766 6999";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-blue-500 selection:text-white">
      {/* Navigation Header */}
      <header className="border-b border-slate-800 bg-slate-900/60 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center font-black text-xl text-white shadow-lg shadow-blue-500/20">
              W
            </div>
            <div>
              <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-blue-400 to-indigo-300 bg-clip-text text-transparent">
                Weerakkodi POS
              </span>
              <span className="text-[10px] block text-slate-400 font-bold uppercase tracking-wider">
                Desktop Edition (Windows)
              </span>
            </div>
          </div>
          <Link
            href="/login"
            className="text-xs font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-xl transition-all border border-slate-700"
          >
            Web Portal එකට යන්න →
          </Link>
        </div>
      </header>

      {/* Main Hero & Download Section */}
      <main className="max-w-4xl mx-auto px-4 py-12 flex-1 flex flex-col items-center justify-center text-center">
        {/* Badge */}
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-bold mb-6">
          <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping" />
          Windows 10 / 11 සඳහා සූදානම් (v5.5 Dual-Storage Edition)
        </div>

        {/* Title */}
        <h1 className="text-4xl md:text-5xl font-black tracking-tight text-white mb-4 leading-tight">
          පරිගණකය සඳහා <span className="bg-gradient-to-r from-blue-400 via-indigo-300 to-cyan-400 bg-clip-text text-transparent">Weerakkodi POS App</span> එක බාගත කරගන්න
        </h1>

        <p className="text-base md:text-lg text-slate-400 max-w-2xl mb-8 leading-relaxed">
          අන්තර්ජාලය නොමැතිව වුවද 100% Offline ක්‍රියාත්මක වන, දත්ත නැති නොවන Dual-Storage (IndexedDB + Hard Disk Backup) තාක්ෂණයෙන් යුතු නිල Desktop මෘදුකාංගය.
        </p>

        {/* Big Download Button */}
        <div className="w-full max-w-md bg-slate-900/80 border border-slate-800 p-6 rounded-3xl shadow-2xl backdrop-blur-xl mb-10 flex flex-col items-center">
          <a
            href={DOWNLOAD_URL}
            className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-extrabold text-lg shadow-xl shadow-blue-600/30 flex items-center justify-center gap-3 transition-all transform hover:-translate-y-0.5 active:translate-y-0 cursor-pointer"
          >
            <span className="text-2xl">⬇️</span>
            <span>Download for Windows (.exe)</span>
          </a>

          <div className="flex items-center justify-between w-full mt-4 text-[11px] text-slate-500 font-medium px-2">
            <span>💻 64-bit Architecture</span>
            <span>📦 Size: ~95 MB</span>
            <span>🛡️ 100% Virus Free</span>
          </div>
        </div>

        {/* Feature Highlights */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-left w-full mb-12">
          <div className="p-5 rounded-2xl bg-slate-900/40 border border-slate-800/80">
            <div className="text-2xl mb-2">⚡</div>
            <h3 className="font-bold text-white text-sm mb-1">100% Offline Speed</h3>
            <p className="text-xs text-slate-400 leading-relaxed">Internet නැතත් POS බිල්පත් සහ තොග කළමනාකරණය සුපිරි වේගයෙන් සිදුකල හැක.</p>
          </div>
          <div className="p-5 rounded-2xl bg-slate-900/40 border border-slate-800/80">
            <div className="text-2xl mb-2">💾</div>
            <h3 className="font-bold text-white text-sm mb-1">Dual-Storage ආරක්ෂාව</h3>
            <p className="text-xs text-slate-400 leading-relaxed">දත්ත ඔබගේ පරිගණකයේ Hard Disk (D:\ හෝ C:\) තුළ Master JSON ලෙස auto-save වේ.</p>
          </div>
          <div className="p-5 rounded-2xl bg-slate-900/40 border border-slate-800/80">
            <div className="text-2xl mb-2">☁️</div>
            <h3 className="font-bold text-white text-sm mb-1">Pro Cloud Backup</h3>
            <p className="text-xs text-slate-400 leading-relaxed">අවශ්‍ය නම් WhatsApp මඟින් සම්බන්ධ වී Cloud Sync පහසුකම ලබාගත හැක.</p>
          </div>
        </div>

        {/* Installation Instructions */}
        <div className="w-full text-left bg-slate-900/60 border border-slate-800 p-6 rounded-2xl">
          <h2 className="text-sm font-bold text-slate-200 mb-3 flex items-center gap-2">
            <span>⚙️</span> Install කරගන්නා ආකාරය (පියවර):
          </h2>
          <ol className="text-xs text-slate-400 space-y-2.5 list-decimal list-inside leading-relaxed">
            <li>ඉහත <b className="text-slate-200">Download for Windows</b> බොත්තම ඔබා Setup ගොනුව බාගත කරන්න.</li>
            <li>බාගත වූ <b className="text-slate-200">Weerakkodi.POS.Setup.1.0.0.exe</b> ගොනුව විවෘත (Open) කරන්න.</li>
            <li>
              Windows Defender නිවේදනයක් (<span className="text-amber-400">&quot;Windows protected your PC&quot;</span>) පැමිණියහොත්:
              <br />
              👉 <b className="text-blue-400">&quot;More info&quot;</b> ක්ලික් කර <b className="text-green-400">&quot;Run anyway&quot;</b> යන්න තෝරන්න.
            </li>
            <li>මෘදුකාංගය ස්වයංක්‍රීයව ඔබගේ Desktop එක මත Icon එකක් සාදමින් විවෘත වේ.</li>
          </ol>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-900/40 py-6 text-center text-xs text-slate-500">
        <p>
          සහාය හෝ Pro සක්‍රීය කරගැනීමට:{' '}
          <a
            href={`https://wa.me/${WHATSAPP_RAW}?text=Hello%20Weerakkodi%20POS,%20I%20need%20assistance`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-400 hover:text-emerald-300 font-bold underline transition-colors"
          >
            WhatsApp {WHATSAPP_DISPLAY}
          </a>
        </p>
        <p className="mt-1">© {new Date().getFullYear()} Weerakkodi POS. All rights reserved.</p>
      </footer>
    </div>
  );
}