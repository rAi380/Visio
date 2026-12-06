import { ArrowRight, GraduationCap, Presentation, Video } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../components/ui/Button.jsx';
import { Input, Label } from '../components/ui/Primitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function AuthPage({ initialMode = 'login' }) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('teacher');
  const [department, setDepartment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login({ email, password });
        toast.success('Signed in to VisioMeet AI');
      } else {
        await register({ name, email, password, role, department });
        toast.success('Account created successfully');
      }
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12">
      {/* Left Showcase Column */}
      <div className="lg:col-span-7 bg-slate-950 text-white p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden">
        <div className="relative z-10 flex items-center gap-2.5 font-display text-xl font-bold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Video className="h-5 w-5" />
          </span>
          VisioMeet AI
        </div>

        <div className="relative z-10 my-10 max-w-xl">
          <p className="text-sm font-medium text-blue-400 mb-3">
            Intelligent Video Conferencing for Educators
          </p>
          <h1 className="font-display text-3xl lg:text-5xl font-bold tracking-tight leading-tight text-balance">
            Speak your lecture. Watch the right diagram appear live.
          </h1>
          <p className="mt-4 text-base text-slate-300 leading-relaxed">
            VisioMeet AI listens to your classroom explanation in real time, understands the educational concept, and retrieves open-licensed scientific diagrams so you never pause to search tabs mid-lecture.
          </p>

          <div className="mt-8 rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
            <img
              src="/src/assets/images/educator_studio_classroom_1796538745400.jpg"
              alt="Educator teaching biology in a modern sunlit lecture hall with anatomical heart diagram"
              className="w-full h-64 object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-4 text-xs text-slate-400">
          <span>WebRTC Live Video</span>
          <span aria-hidden="true">·</span>
          <span>English & Hindi Transcription</span>
          <span aria-hidden="true">·</span>
          <span>Wikimedia Commons Diagrams</span>
          <span aria-hidden="true">·</span>
          <span>Automated Study Quizzes</span>
        </div>
      </div>

      {/* Right Auth Form Column */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-12 bg-white">
        <div className="w-full max-w-md space-y-7">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              {mode === 'login' ? 'Sign in to your classroom' : 'Create your VisioMeet account'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              {mode === 'login'
                ? 'Access your upcoming lectures, live rooms, and AI notes.'
                : 'Choose Teacher to host AI-assisted classes or Student to join.'}
            </p>
          </div>

          <div className="flex p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="space-y-2">
                  <Label>Account Role</Label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRole('teacher')}
                      className={`flex items-center gap-2.5 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        role === 'teacher'
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Presentation className="h-4 w-4 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold">Teacher</p>
                        <p className="text-xs opacity-75">Host & AI control</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRole('student')}
                      className={`flex items-center gap-2.5 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        role === 'student'
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <GraduationCap className="h-4 w-4 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold">Student</p>
                        <p className="text-xs opacity-75">Join & study notes</p>
                      </div>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="name">Full Name</Label>
                  <Input
                    id="name"
                    required
                    placeholder="Dr. Meera Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="department">Subject or Department (optional)</Label>
                  <Input
                    id="department"
                    placeholder="Biology & Life Sciences"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="email">Email Address</Label>
              <Input
                id="email"
                type="email"
                required
                placeholder="educator@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={6}
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <Button type="submit" className="w-full h-11" disabled={submitting}>
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
