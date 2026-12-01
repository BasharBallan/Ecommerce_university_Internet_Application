import { useEffect, useRef, useState } from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Snackbar,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";

import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import ShoppingBagOutlinedIcon from "@mui/icons-material/ShoppingBagOutlined";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import VolumeUpOutlinedIcon from "@mui/icons-material/VolumeUpOutlined";
import VolumeOffOutlinedIcon from "@mui/icons-material/VolumeOffOutlined";

import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuthStore } from "../../../Store/AuthStore";
import { getPusherClient } from "../../../apiServices/pusherClient";
import { getToken } from "../../../apiServices/cookie";

const drawerWidth = 250;

const menuItems = [
  {
    label: "Dashboard",
    path: "/admin",
    icon: <DashboardOutlinedIcon />,
  },
  {
    label: "Products",
    path: "/admin/products",
    icon: <Inventory2OutlinedIcon />,
  },
  {
    label: "Orders",
    path: "/admin/orders",
    icon: <ShoppingBagOutlinedIcon />,
  },
];

interface SystemAlertBanner {
  status: "firing" | "resolved";
  alertname: string;
  severity: string;
  summary: string;
  description?: string;
}

/**
 * Play a crisp synthesized alert chime via Web Audio API (no external audio file needed).
 */
function playAlertChime(isFiring: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes = isFiring ? [880, 660, 880] : [523.25, 659.25];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isFiring ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.16);
      gain.gain.setValueAtTime(0.18, ctx.currentTime + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.16 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.16);
      osc.stop(ctx.currentTime + idx * 0.16 + 0.15);
    });
  } catch {
    // Browser autoplay policy may suppress audio before user interaction
  }
}

export default function AdminLayout() {
  const navigate = useNavigate();

  const fullName = useAuthStore((state) => state.full_name);
  const role = useAuthStore((state) => state.role);
  const logout = useAuthStore((state) => state.logout);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [liveAlert, setLiveAlert] = useState<SystemAlertBanner | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    const token = getToken();
    if (role !== "admin" || !token) return;

    const pusher = getPusherClient();
    const adminChannel = pusher.subscribe("private-admin");

    adminChannel.bind("SYSTEM_ALERT", (payload: SystemAlertBanner) => {
      const isFiring = payload.status === "firing";
      setLiveAlert({
        status: isFiring ? "firing" : "resolved",
        alertname: payload.alertname || "SystemAlert",
        severity: payload.severity || "warning",
        summary: payload.summary || "System alert received",
        description: payload.description,
      });

      if (soundEnabledRef.current) {
        playAlertChime(isFiring);
      }
    });

    return () => {
      adminChannel.unbind_all();
      pusher.unsubscribe("private-admin");
      pusher.disconnect();
    };
  }, [role]);

  if (role !== "admin") {
    return (
      <Box sx={{ p: 4 }}>
        <Typography variant="h5" gutterBottom>
          Access denied
        </Typography>

        <Typography color="text.secondary" sx={{ mb: 2 }}>
          You must sign in with an administrator account to access this page.
        </Typography>

        <Button
          variant="contained"
          onClick={() => navigate("/login")}
        >
          Go to login
        </Button>
      </Box>
    );
  }

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <Box sx={{ display: "flex", minHeight: "100vh", bgcolor: "#f7f8fc" }}>
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          zIndex: (theme) => theme.zIndex.drawer + 1,
          bgcolor: "#ffffff",
          color: "#172033",
          borderBottom: "1px solid #e8eaf0",
        }}
      >
        <Toolbar sx={{ justifyContent: "space-between" }}>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            ShopEase · Admin
          </Typography>

          <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
            <Tooltip title={soundEnabled ? "Alert sound enabled (click to mute)" : "Alert sound muted (click to enable)"}>
              <IconButton
                size="small"
                color={soundEnabled ? "primary" : "default"}
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) playAlertChime(false);
                }}
              >
                {soundEnabled ? <VolumeUpOutlinedIcon /> : <VolumeOffOutlinedIcon />}
              </IconButton>
            </Tooltip>

            <Typography variant="body2" color="text.secondary">
              {fullName ?? "Administrator"}
            </Typography>

            <Button
              color="inherit"
              startIcon={<LogoutOutlinedIcon />}
              onClick={handleLogout}
            >
              Logout
            </Button>
          </Box>
        </Toolbar>
      </AppBar>

      <Drawer
        variant="permanent"
        sx={{
          width: drawerWidth,
          flexShrink: 0,
          "& .MuiDrawer-paper": {
            width: drawerWidth,
            boxSizing: "border-box",
            borderRight: "1px solid #e8eaf0",
            bgcolor: "#ffffff",
          },
        }}
      >
        <Toolbar />

        <Box sx={{ px: 2, py: 3 }}>
          <Typography variant="overline" color="text.secondary">
            MANAGEMENT
          </Typography>

          <List sx={{ mt: 1 }}>
            {menuItems.map((item) => (
              <ListItemButton
                key={item.path}
                component={NavLink}
                to={item.path}
                end={item.path === "/admin"}
                sx={{
                  mb: 0.5,
                  borderRadius: 2,
                  color: "#596579",
                  "&.active": {
                    bgcolor: "#e9edff",
                    color: "#3949ab",
                    fontWeight: 700,
                  },
                }}
              >
                <ListItemIcon sx={{ color: "inherit", minWidth: 40 }}>
                  {item.icon}
                </ListItemIcon>

                <ListItemText primary={item.label} />
              </ListItemButton>
            ))}
          </List>

          <Divider sx={{ my: 2 }} />

          <Typography variant="caption" color="text.secondary">
            Store administration
          </Typography>
        </Box>
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1, minWidth: 0 }}>
        <Toolbar />

        <Box sx={{ p: { xs: 2, md: 4 } }}>
          <Outlet />
        </Box>
      </Box>

      {/* Real-time Alertmanager -> Soketi System Alert Notification */}
      <Snackbar
        open={Boolean(liveAlert)}
        autoHideDuration={10000}
        onClose={() => setLiveAlert(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert
          onClose={() => setLiveAlert(null)}
          severity={liveAlert?.status === "firing" ? "error" : "success"}
          variant="filled"
          sx={{ width: "100%", boxShadow: 4 }}
        >
          <strong>
            {liveAlert?.status === "firing" ? "🚨 SYSTEM ALERT FIRING: " : "✅ ALERT RESOLVED: "}
            {liveAlert?.summary}
          </strong>
          {liveAlert?.description ? (
            <Box sx={{ fontSize: "0.82rem", mt: 0.5 }}>{liveAlert.description}</Box>
          ) : null}
        </Alert>
      </Snackbar>
    </Box>
  );
}
