import React, { useState } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { useAuth } from '../contexts/AuthContext';
import { Link, useNavigate, Navigate } from 'react-router-dom';
import { UserPlus, Loader2, AlertCircle } from 'lucide-react';
import api from '../lib/axios';

const Register = () => {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [error, setError] = useState('');

  if (user) {
    const path = user.role === 'RECRUITER' ? '/recruiter' : user.role === 'ADMIN' ? '/admin' : '/student';
    return <Navigate to={path} replace />;
  }

  const handleGoogleSuccess = async (credentialResponse) => {
    setError('');
    setIsSigningIn(true);
    try {
      const { data } = await api.post(
        '/auth/google',
        { token: credentialResponse.credential },
        { timeout: 15000 }
      );
      login(data.user, data.accessToken);

      if (data.user.status === 'PENDING') {
        navigate('/onboarding/role');
      } else {
        navigate(`/${data.user.role.toLowerCase()}`);
      }
    } catch (err) {
      console.error('Registration Failed:', err);
      const message =
        err.code === 'ECONNABORTED'
          ? 'Sign-up is taking too long. Please check your connection and backend database, then try again.'
          : err.response?.data?.message || 'Unable to create your account right now. Please try again.';
      setError(message);
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-card p-8 rounded-2xl border border-border shadow-sm text-center">
        <div className="flex justify-center mb-6">
          <div className="bg-primary text-primary-foreground p-3 rounded-xl">
            <UserPlus size={32} />
          </div>
        </div>
        <h1 className="text-2xl font-bold mb-2">Create an Account</h1>
        <p className="text-muted-foreground mb-8">Join HireSense AI seamlessly with your Google Account.</p>

        {error && (
          <div className="mb-5 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm flex items-start gap-2 text-left">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col items-center justify-center mb-6 min-h-[44px]">
          {isSigningIn ? (
            <div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-border bg-muted/50 text-sm font-medium text-foreground">
              <Loader2 size={16} className="animate-spin text-primary" />
              <span>Creating your account...</span>
            </div>
          ) : (
            <GoogleLogin
              onSuccess={handleGoogleSuccess}
              onError={() => setError('Google sign-up popup failed or was cancelled.')}
              shape="rectangular"
              theme="outline"
              size="large"
              text="signup_with"
            />
          )}
        </div>

        <div className="mt-8 pt-6 border-t border-border">
          <p className="text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link to="/login" className="text-primary hover:underline font-medium">
              Log in instead
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Register;
