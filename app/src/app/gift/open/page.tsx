"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Onboard } from "@/components/core/Onboard";
import { GiftLinkSlip } from "@/components/gift/GiftLinkSlip";
import { GiftReveal } from "@/components/gift/GiftReveal";
import { useNow } from "@/components/programs/kit";
import { Screen } from "@/components/ui";
import { getAccount, useAccount } from "@/lib/chain/account";
import { addContact, registerMe } from "@/lib/social/contacts";
import { openGift, parseGiftLink, readGiftLink, type GiftLink } from "@/lib/links/giftLinks";
import { humanError } from "@/lib/chain/errors";
import { nameOf } from "@/lib/chain/names";
import { same } from "@/lib/chain/programs";

// A gift link (approved /demo E1, Oct 13). Ready to open → GiftReveal: the box drops in, tap it → collect
// behind the pop → the note unfolds → drag it away. Anything else (not open yet, gone, the sender's own
// link) → GiftLinkSlip, printed with a stamp. Whoever opens it first on the date keeps it.
// The link key lives in the URL fragment (#id.key&m=…), which browsers never send to a server.
const onHash = (cb: () => void) => (addEventListener("hashchange", cb), () => removeEventListener("hashchange", cb));

export default function OpenGiftLink() {
  const hash = useSyncExternalStore(onHash, () => location.hash, () => null);
  if (hash === null) return <Screen title="Kin">{null}</Screen>;
  // key: a new link in the same tab starts fresh (else the last gift's state stays on screen).
  return <GiftLinkScreen key={hash} hash={hash} />;
}

function GiftLinkScreen({ hash }: { hash: string }) {
  const link = parseGiftLink(hash);
  const id = link?.id;
  const { profile } = useAccount();
  const me = profile?.address;
  const now = useNow();
  const router = useRouter();
  const [info, setInfo] = useState<(GiftLink & { sender: string }) | null>(null);
  const [phase, setPhase] = useState<"view" | "signup" | "opening">("view");
  const [resume, setResume] = useState(false); // back from sign-up on the box: open straight away
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!id) return;
    readGiftLink(id)
      .then(async (g) => setInfo({ ...g, sender: await nameOf(g.from).catch(() => "") }))
      // Record gone = already opened or taken back.
      .catch(() => setErr("This gift is no longer available."));
  }, [id]);

  /** Collect it into my balance (the link key proves I hold the link). */
  async function collect(i: GiftLink & { sender: string }) {
    if (!link) throw new Error("link incomplete"); // not link!.id: React Compiler would read it at render
    await getAccount();
    await openGift(link.id, link.key);
    void registerMe();
    if (i.sender) void addContact({ address: i.from, name: i.sender }).catch(() => {});
  }

  async function open() {
    if (!info) return;
    setErr("");
    setPhase("opening");
    try {
      await collect(info);
      setInfo({ ...info, settled: true });
    } catch (e) {
      setErr(humanError(e));
    }
    setPhase("view");
  }

  // Ready = open date passed, still there, and not the sender's own link.
  // info isn't updated by the reveal's own open, so the reveal stays put until they leave.
  const ready = !!info && !info.settled && now >= info.unlockAt && !same(info.from, me);

  if (phase === "signup") return <Screen title="Your gift is waiting"><Onboard onDone={() => { setPhase("view"); if (ready) setResume(true); }} /></Screen>;

  if (ready && link && info) {
    return (
      <GiftReveal amount={info.amount} sender={info.sender} msg={link.message} signedIn={!!profile} resume={resume}
        onSignup={() => setPhase("signup")} onLeave={() => router.replace(profile ? "/home" : "/")}
        onOpen={async (say) => {
          say("Opening your gift…");
          await collect(info);
        }} />
    );
  }

  return <GiftLinkSlip link={link} info={info} err={err} phase={phase} justBound={false} me={me} profile={profile}
    onSignup={() => setPhase("signup")} onOpen={open} />;
}
