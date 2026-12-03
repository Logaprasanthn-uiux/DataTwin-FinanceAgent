"use client";

import dynamic from "next/dynamic";

// The app reads window/sessionStorage during render, so it is loaded client-only.
const App = dynamic(() => import("./App"), { ssr: false });

export default function ClientApp() {
  return (
    <div id="root">
      <App />
    </div>
  );
}
