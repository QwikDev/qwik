import { component$ } from "@builder.io/qwik";
import { Link, routeLoader$, useNavigate } from "@builder.io/qwik-city";

export const useMessage = routeLoader$(({ cookie }) => {
  return cookie.get("message")?.value ?? "before";
});

export default component$(() => {
  const message = useMessage();
  const nav = useNavigate();

  return (
    <div>
      <p id="message">{message.value}</p>
      <Link href=".">Prefetch this page</Link>
      <button onClick$={() => nav()}>Reload</button>
    </div>
  );
});
