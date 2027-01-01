import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AuroraBackground } from '../components/AuroraBackground';
import { BrandLogo } from '../components/BrandLogo';
import { RouteJourney } from '../components/RouteJourney';
import { useAuth } from '../context/AuthContext';

export function RegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { register } = useAuth();
  const navigate = useNavigate();

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
    if (error) setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (form.password.length < 6) {
      setError('Use at least 6 characters for your password.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await register({ name: form.name, email: form.email, password: form.password });
      toast.success('Your Routiq workspace is ready.', { description: 'You have been signed in automatically.' });
      navigate('/', { replace: true });
    } catch (submitError) {
      setError(submitError.status === 409 ? 'Email already registered. Try signing in instead.' : submitError.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuroraBackground className="auth-aurora">
      <div className="auth-layout register-layout">
        <section className="auth-story">
          <div className="auth-story-top"><BrandLogo light /><span className="story-chip"><Check size={13} /> First account = admin</span></div>
          <div className="auth-story-copy"><p className="eyebrow">One operating rhythm</p><h1>Move with<br /><em>more signal.</em></h1><p className="auth-story-description">Start with a shared source of truth for the routes, resources, and relationships behind every delivery.</p></div>
          <div className="route-stage"><RouteJourney /></div>
          <div className="auth-story-footer"><span>DESIGNED FOR CLARITY</span><span className="story-footer-line" /><span>02 / 04</span></div>
        </section>
        <section className="auth-panel-wrap">
          <motion.div className="auth-card register-card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: 'easeOut' }}>
            <div className="mobile-auth-brand"><BrandLogo /></div>
            <Link className="back-link" to="/login"><ArrowLeft size={15} /> Back to sign in</Link>
            <div className="auth-card-heading"><div className="auth-card-icon"><UserRound size={18} /></div><p className="eyebrow">Start your journey</p><h2>Create your account</h2><p>Set up your team's command center in minutes.</p></div>
            <form className="auth-form" onSubmit={handleSubmit}>
              <label className="field-label" htmlFor="name">Full name</label>
              <div className="field-wrap"><UserRound size={17} /><input id="name" name="name" type="text" autoComplete="name" placeholder="Aarav Mehta" value={form.name} onChange={updateField} required /></div>
              <label className="field-label" htmlFor="register-email">Work email</label>
              <div className="field-wrap"><Mail size={17} /><input id="register-email" name="email" type="email" autoComplete="email" placeholder="you@company.com" value={form.email} onChange={updateField} required /></div>
              <label className="field-label" htmlFor="register-password">Password</label>
              <div className="field-wrap"><LockKeyhole size={17} /><input id="register-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="At least 6 characters" value={form.password} onChange={updateField} required minLength={6} /><button type="button" className="field-action" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
              <label className="field-label" htmlFor="confirm-password">Confirm password</label>
              <div className="field-wrap"><LockKeyhole size={17} /><input id="confirm-password" name="confirmPassword" type={showConfirm ? 'text' : 'password'} autoComplete="new-password" placeholder="Repeat your password" value={form.confirmPassword} onChange={updateField} required /><button type="button" className="field-action" onClick={() => setShowConfirm((value) => !value)} aria-label={showConfirm ? 'Hide password' : 'Show password'}>{showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
              <AnimatePresence initial={false}>{error && <motion.div className="form-error" role="alert" initial={{ opacity: 0, height: 0, y: -5 }} animate={{ opacity: 1, height: 'auto', y: 0 }} exit={{ opacity: 0, height: 0, y: -5 }}><span>!</span>{error}</motion.div>}</AnimatePresence>
              <p className="admin-note"><span className="admin-note-dot" /> The first account created becomes admin.</p>
              <button className="primary-button auth-submit" type="submit" disabled={isSubmitting}>{isSubmitting ? <span className="button-spinner" /> : <><span>Create workspace</span><ArrowRight size={17} /></>}</button>
            </form>
            <p className="auth-switch">Already have an account? <Link to="/login">Sign in <ArrowRight size={15} /></Link></p>
          </motion.div>
          <p className="auth-legal">Your data stays yours. Routiq is built to make the daily work feel lighter.</p>
        </section>
      </div>
    </AuroraBackground>
  );
}
