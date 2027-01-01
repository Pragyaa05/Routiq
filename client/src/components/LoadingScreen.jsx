import { motion } from 'framer-motion';
import { BrandLogo } from './BrandLogo';

export function LoadingScreen() {
  return (
    <div className="loading-screen">
      <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} className="loading-lockup">
        <BrandLogo />
        <div className="loading-bar"><span /></div>
      </motion.div>
    </div>
  );
}
