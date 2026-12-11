import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  FiArrowLeft,
  FiLock,
  FiMoon,
  FiPhone,
  FiShield,
  FiSun,
} from 'react-icons/fi';
import { motion } from 'framer-motion';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider.tsx';
import { useThemeMode } from '../providers/ThemeProvider.tsx';
import { ApiError } from '../services/api-client.ts';

type SignInStep = 'phone' | 'otp';

export function SignInPage() {
  const {
    user,
    status,
    sessionExpiredMessage,
    clearSessionExpiredMessage,
    requestOtp,
    verifyOtp,
  } = useAuth();
  const { mode, toggleMode } = useThemeMode();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  const [step, setStep] = useState<SignInStep>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (status === 'signed-in' && user) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleRequestOtp = async (values: { phone: string }) => {
    const normalizedInput = values.phone.trim();
    setSubmitting(true);
    setError(null);
    clearSessionExpiredMessage();
    try {
      const result = await requestOtp(normalizedInput);
      setPhone(normalizedInput);
      setOtp('');
      setCooldown(result.cooldownSeconds || 30);
      setStep('otp');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to send verification code. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (values: { otp: string }) => {
    setSubmitting(true);
    setError(null);
    try {
      await verifyOtp(phone, values.otp.trim());
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to verify OTP. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || !phone) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await requestOtp(phone);
      setCooldown(result.cooldownSeconds || 30);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to resend OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="partner-signin-shell">
      <div style={{ position: 'fixed', top: 16, right: 16 }}>
        <Button
          type="text"
          aria-label={mode === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          icon={mode === 'light' ? <FiMoon size={18} /> : <FiSun size={18} />}
          onClick={toggleMode}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        style={{ width: '100%', maxWidth: 420 }}
      >
        <Card className="partner-signin-card" styles={{ body: { padding: 28 } }}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Space size={10} align="center">
                <span className="partner-brand-mark">H</span>
                <div>
                  <Typography.Title level={4} style={{ margin: 0, lineHeight: 1.2 }}>
                    TheHomez Partner
                  </Typography.Title>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    Operations Portal
                  </Typography.Text>
                </div>
              </Space>
              <Tag color="volcano" style={{ marginInlineEnd: 0, fontWeight: 600 }}>
                B2B PARTNER
              </Tag>
            </div>

            {sessionExpiredMessage ? (
              <Alert
                type="warning"
                showIcon
                message={sessionExpiredMessage}
                closable
                onClose={clearSessionExpiredMessage}
              />
            ) : null}

            {error ? <Alert type="error" showIcon message={error} /> : null}

            {step === 'phone' ? (
              <Form
                layout="vertical"
                onFinish={(values) => void handleRequestOtp(values)}
                initialValues={{ phone }}
                requiredMark={false}
              >
                <Form.Item
                  name="phone"
                  label="Registered Partner Mobile Number"
                  rules={[
                    { required: true, message: 'Enter your registered mobile number' },
                    {
                      pattern: /^(\+91)?[6-9]\d{9}$|^\+[1-9]\d{9,14}$/,
                      message: 'Enter a valid 10-digit Indian mobile number or E.164 format',
                    },
                  ]}
                >
                  <Input
                    size="large"
                    prefix={<FiPhone size={15} style={{ opacity: 0.6 }} aria-hidden="true" />}
                    placeholder="e.g. +919876543210 or 9876543210"
                    autoComplete="tel"
                    inputMode="tel"
                    disabled={submitting}
                  />
                </Form.Item>

                <Button
                  type="primary"
                  htmlType="submit"
                  size="large"
                  block
                  loading={submitting}
                >
                  Send Verification Code
                </Button>
              </Form>
            ) : (
              <Form
                layout="vertical"
                onFinish={(values) => void handleVerifyOtp(values)}
                initialValues={{ otp }}
                requiredMark={false}
              >
                <Space
                  style={{
                    width: '100%',
                    justifyContent: 'space-between',
                    marginBottom: 12,
                  }}
                >
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    Code sent to <strong>{phone}</strong>
                  </Typography.Text>
                  <Button
                    type="link"
                    size="small"
                    icon={<FiArrowLeft size={13} aria-hidden="true" />}
                    onClick={() => {
                      setStep('phone');
                      setError(null);
                    }}
                    disabled={submitting}
                    style={{ paddingInline: 0 }}
                  >
                    Change
                  </Button>
                </Space>

                <Form.Item
                  name="otp"
                  label="6-Digit Verification Code"
                  rules={[
                    { required: true, message: 'Enter the 6-digit OTP' },
                    { pattern: /^\d{6}$/, message: 'OTP must be exactly 6 numeric digits' },
                  ]}
                >
                  <Input
                    size="large"
                    prefix={<FiLock size={15} style={{ opacity: 0.6 }} aria-hidden="true" />}
                    placeholder="Enter 6-digit OTP"
                    maxLength={6}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    disabled={submitting}
                  />
                </Form.Item>

                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  <Button
                    type="primary"
                    htmlType="submit"
                    size="large"
                    block
                    loading={submitting}
                  >
                    Verify &amp; Sign In
                  </Button>

                  <Button
                    type="text"
                    size="small"
                    block
                    disabled={cooldown > 0 || submitting}
                    onClick={() => void handleResend()}
                  >
                    {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend verification code'}
                  </Button>
                </Space>
              </Form>
            )}

            <div
              style={{
                borderTop: '1px solid var(--partner-border)',
                paddingTop: 12,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              <FiShield
                size={15}
                style={{ color: '#64748b', marginTop: 2, flexShrink: 0 }}
                aria-hidden="true"
              />
              <Typography.Text type="secondary" style={{ fontSize: 12, lineHeight: 1.5 }}>
                Partner accounts are provisioned by TheHomez Operations. Only active partner
                accounts can authenticate.
              </Typography.Text>
            </div>
          </Space>
        </Card>
      </motion.div>
    </main>
  );
}
