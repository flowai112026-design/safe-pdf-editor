import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Header, PrivacyBadge } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { site } from "@/config/site";

type Props={title:string;seoTitle?:string;metaDescription:string;h1:string;subtitle:string;children:React.ReactNode;guideSections?:{heading:string;body:string}[];faqs?:{question:string;answer:string}[]};
export function ToolLayout({title,seoTitle,metaDescription,h1,subtitle,children,guideSections=[],faqs=[]}:Props){
 useEffect(()=>{document.title=seoTitle??`${title} | ${site.name}`;let meta=document.querySelector('meta[name="description"]');if(!meta){meta=document.createElement("meta");meta.setAttribute("name","description");document.head.appendChild(meta)}meta.setAttribute("content",metaDescription)},[title,seoTitle,metaDescription]);
 return <><Header/><main className="mx-auto max-w-5xl px-5 pb-8 pt-10 lg:px-8 lg:pt-14"><div className="mb-8"><div className="mb-4 flex items-center gap-2 text-xs font-medium text-slate-500"><Link to="/" className="hover:text-blue-700">Home</Link><ChevronRight size={14}/><span>{title}</span></div><p className="mb-3 text-sm font-semibold text-blue-700">SafePDFDesk tools</p><h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{h1}</h1><p className="mt-3 max-w-2xl text-base leading-7 text-slate-600">{subtitle}</p></div><section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_8px_32px_-20px_rgba(15,23,42,0.25)] sm:p-8"><div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold text-slate-900">Your workspace</h2><PrivacyBadge/></div>{children}</section>
 {guideSections.length>0&&<article className="prose prose-slate mt-16 max-w-none prose-headings:tracking-tight prose-a:text-blue-700"><p className="text-xs font-bold uppercase tracking-[.14em] text-blue-700">The SafePDFDesk guide</p>{guideSections.map((s,i)=><section key={i}><h2>{s.heading}</h2><p>{s.body}</p></section>)}</article>}{faqs.length>0&&<section className="mt-14"><p className="text-xs font-bold uppercase tracking-[.14em] text-blue-700">Common questions</p><h2 className="mt-2 text-2xl font-bold text-slate-900">Frequently asked questions</h2><Accordion type="single" collapsible className="mt-5">{faqs.map((f,i)=><AccordionItem key={i} value={`item-${i}`}><AccordionTrigger className="text-left font-semibold text-slate-800">{f.question}</AccordionTrigger><AccordionContent className="leading-7 text-slate-600">{f.answer}</AccordionContent></AccordionItem>)}</Accordion></section>}</main><Footer/></>;
}
