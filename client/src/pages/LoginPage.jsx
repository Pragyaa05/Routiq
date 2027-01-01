import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, MoveRight } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AuroraBackground } from '../components/AuroraBackground';
import { BrandLogo } from '../components/BrandLogo';
import { RouteJourney } from '../components/RouteJourney';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
    if (error) setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      await login(form);
      toast.success('You are back in the control tower.', { description: 'Your workspace is ready.' });
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuroraBackground className="auth-aurora">
      <div className="auth-layout">
        <section className="auth-story">
          <div className="auth-story-top"><BrandLogo light /><span className="story-chip"><span /> Live operations</span></div>
          <div className="auth-story-copy">
            <p className="eyebrow">The logistics layer for teams in motion</p>
            <h1>Make every mile<br /><em>feel intentional.</em></h1>
            <p className="auth-story-description">Routiq brings shipments, fleet, people, and the next best action into one calm, confident view.</p>
          </div>
          <div className="route-stage"><RouteJourney /></div>
          <div className="auth-story-footer"><span>BUILT FOR THE LONG HAUL</span><span className="story-footer-line" /><span>01 / 04</span></div>
        </section>

        <section className="auth-panel-wrap">
          <motion.div className="auth-card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: 'easeOut' }}>
            <div className="mobile-auth-brand"><BrandLogo /></div>
            <div className="auth-card-heading"><div className="auth-card-icon"><LockKeyhole size={18} /></div><p className="eyebrow">Welcome back</p><h2>Sign in to Routiq</h2><p>Pick up where your operations left off.</p></div>
            <form className="auth-form" onSubmit={handleSubmit}>
              <label className="field-label" htmlFor="email">Work email</label>
              <div className="field-wrap"><Mail size={17} /><input id="email" name="email" type="email" autoComplete="email" placeholder="you@company.com" value={form.email} onChange={updateField} required /></div>
              <div className="field-label-row"><label className="field-label" htmlFor="password">Password</label><button type="button" className="text-button" onClick={() => toast.info('Password recovery will be available soon.')}>Forgot password?</button></div>
              <div className="field-wrap"><LockKeyhole size={17} /><input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={form.password} onChange={updateField} required /><button type="button" className="field-action" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
              <AnimatePresence initial={false}>{error && <motion.div className="form-error" role="alert" initial={{ opacity: 0, height: 0, y: -5 }} animate={{ opacity: 1, height: 'auto', y: 0 }} exit={{ opacity: 0, height: 0, y: -5 }}><span>!</span>{error}</motion.div>}</AnimatePresence>
              <button className="primary-button auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? <span className="button-spinner" /> : <><span>Continue to workspace</span><ArrowRight size={17} /></>}</button>
            </form>
            <div className="auth-divider"><span /> <small>or</small> <span /></div>
            <p className="auth-switch">New to Routiq? <Link to="/register">Create an account <MoveRight size={15} /></Link></p>
          </motion.div>
          <p className="auth-legal">By continuing, you agree to Routiq's <a href="/login" onClick={(event) => event.preventDefault()}>terms</a> and <a href="/login" onClick={(event) => event.preventDefault()}>privacy policy</a>.</p>
        </section>
      </div>
    </AuroraBackground>
  );
}
