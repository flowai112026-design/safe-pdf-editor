import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ShieldCheck, Sun, Moon } from "lucide-react";
import { site, tools } from "@/config/site";

export function Header() {
  const [dark, setDark] = useState(() => localStorage.getItem("safepdfdesk-theme") === "dark");
  useEffect(() => { document.documentElement.classList.toggle("dark-mode", dark); localStorage.setItem("safepdfdesk-theme", dark ? "dark" : "light"); }, [dark]);
  return <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
    <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-5 lg:px-8">
      <div className="flex shrink-0 items-center gap-4"><Link to="/" aria-label="SafePDFDesk home" className="flex items-center gap-2.5 font-bold tracking-tight text-slate-900"><img src="/favicon.svg" alt="" className="h-9 w-9 rounded-xl"/><span className="text-lg">SafePDF<span className="text-blue-600">Desk</span></span></Link><Link to="/edit-pdf" className="hidden rounded-full bg-blue-50 px-3.5 py-2 text-sm font-bold text-blue-700 hover:bg-blue-100 sm:inline-flex">Edit PDF</Link></div>
      <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
        <div className="group relative"><button className="flex items-center gap-1 py-5 hover:text-blue-700">All PDF Tools <ChevronDown size={15}/></button><div className="invisible absolute left-0 top-full grid w-[430px] grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-3 opacity-0 shadow-xl transition group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">{tools.map(t=><Link key={t.path} className="rounded-lg px-3 py-2.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700" to={t.path}>{t.title}</Link>)}</div></div>
        <Link to="/guides" className="hover:text-blue-700">Guides</Link><Link to="/about" className="hover:text-blue-700">About</Link><Link to="/contact" className="hover:text-blue-700">Contact</Link>
      </nav>
      <div className="flex items-center gap-2"><button type="button" onClick={() => setDark(value => !value)} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} className="rounded-full border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-100">{dark ? <Sun size={17}/> : <Moon size={17}/>}</button><Link to="/edit-pdf" className="rounded-full bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700">Edit PDF</Link></div>
    </div>
    <nav className="flex gap-5 overflow-x-auto border-t border-slate-100 px-5 py-2.5 text-xs font-semibold text-slate-600 md:hidden"><Link to="/">Home</Link><Link to="/guides">Guides</Link>{tools.map(t=><Link className="whitespace-nowrap" key={t.path} to={t.path}>{t.title}</Link>)}</nav>
  </header>;
}
export function PrivacyBadge() { return <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800"><ShieldCheck size={16}/> Files stay on your device — never uploaded</div>; }
export { site };
