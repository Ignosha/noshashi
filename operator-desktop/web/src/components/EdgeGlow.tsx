/*
 * The window's edge lights up while the Operator listens, thinks or
 * speaks: a soft band of the orb's colours running around the frame, so
 * the state reads from anywhere on the page. Decorative only.
 */
import { AnimatePresence, motion } from "framer-motion";
import { useVoice } from "../voice";

export function EdgeGlow() {
  const { state } = useVoice();
  return (
    <AnimatePresence>
      {state !== "idle" && (
        <motion.div key="edge" className={`edge-glow edge-${state}`} aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}>
          <i className="edge-band" />
          <i className="edge-band edge-bloom" />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
