if (typeof (Map.prototype as any).getOrInsertComputed !== "function") {
  (Map.prototype as any).getOrInsertComputed = function (key: any, callbackfn: (k: any) => any) {
    if (this.has(key)) return this.get(key);
    const value = callbackfn(key);
    this.set(key, value);
    return value;
  };
}
if (typeof (WeakMap.prototype as any).getOrInsertComputed !== "function") {
  (WeakMap.prototype as any).getOrInsertComputed = function (key: any, callbackfn: (k: any) => any) {
    if (this.has(key)) return this.get(key);
    const value = callbackfn(key);
    this.set(key, value);
    return value;
  };
}
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./globals.css";

createRoot(document.getElementById("root")!).render(<App />);

