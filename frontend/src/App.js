import { useRef, useState, useEffect } from "react";
import * as log from "loglevel";

console.log("✅ App.js is running");


// WebSocket URL — uses environment variable if available
const URL_WEB_SOCKET = "wss://unstudious-stanley-dodecastyle.ngrok-free.dev";


let localStream;
let localPeerConnection;
let sendChannel;
let receiveChannel;

const servers = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    {
      urls: "turn:relay.metered.ca:80",
      username: "openai",
      credential: "openai123",
    },
    {
      urls: "turn:relay.metered.ca:443",
      username: "openai",
      credential: "openai123",
    },
    {
      urls: "turn:relay.metered.ca:443?transport=tcp",
      username: "openai",
      credential: "openai123",
    },
  ],
};


const pcConstraints = {
  optional: [{ DtlsSrtpKeyAgreement: true }],
};

export default function App() {
  const [startButtonDisabled, setStartButtonDisabled] = useState(true);
  const [joinButtonDisabled, setJoinButtonDisabled] = useState(true);
  const [callButtonDisabled, setCallButtonDisabled] = useState(true);
  const [hangupButtonDisabled, setHangupButtonDisabled] = useState(true);
  const [sendButtonDisabled, setSendButtonDisabled] = useState(true);
  const [sendMessage, setSendMessage] = useState("");
  const [receiveMessage, setReceiveMessage] = useState("");
  const [channelName, setChannelName] = useState("");
  const [userId, setUserId] = useState(Math.floor(Math.random() * 1000000));
  const ws = useRef(null);

  useEffect(() => {
    const wsClient = new WebSocket(URL_WEB_SOCKET);
    ws.current = wsClient;

    wsClient.onopen = () => {
      log.debug("WebSocket opened");
      setStartButtonDisabled(false);
    };

    wsClient.onclose = () => log.debug("WebSocket closed");

    return () => {
      wsClient.close();
    };
  }, []);

  useEffect(() => {
    if (!ws.current) return;

    ws.current.onmessage = (message) => {
      const parsed = JSON.parse(message.data);
      log.debug("Received message:", parsed);

      switch (parsed.type) {
        case "joined":
          log.debug("Joined channel", parsed.body);
          break;
        case "offer_sdp_received":
          onAnswer(parsed.body);
          break;
        case "answer_sdp_received":
          gotRemoteDescription(parsed.body);
          break;
        default:
          break;
      }
    };
  }, [channelName, userId]);

  const sendWsMessage = (type, body) => {
    ws.current?.send(JSON.stringify({ type, body }));
  };

  const start = () => {
    setStartButtonDisabled(true);
    setJoinButtonDisabled(false);

    navigator.mediaDevices
      .getUserMedia({ audio: true, video: true })
      .then((stream) => {
        localStream = stream;
        const localVideo = document.getElementById("localPlayer");
        if (localVideo) localVideo.srcObject = stream;
      })
      .catch((err) => log.error("getUserMedia error:", err));
  };

  const join = () => {
    if (!channelName) return alert("Channel name is empty");
    if (!userId) return alert("User ID is empty");

    setJoinButtonDisabled(true);
    setCallButtonDisabled(false);

    sendWsMessage("join", { channelName, userId });
  };

  const callOnClick = () => {
    setCallButtonDisabled(true);
    setHangupButtonDisabled(false);

    localPeerConnection = new RTCPeerConnection(servers, pcConstraints);
    localPeerConnection.onicecandidate = gotLocalIceCandidateOffer;
    localPeerConnection.onaddstream = gotRemoteStream;
    createDataChannel();

    localPeerConnection.addStream(localStream);
    localPeerConnection.createOffer().then(gotLocalDescription);
  };

  const hangupOnClick = () => {
    closeDataChannel();
    localPeerConnection.close();
    localPeerConnection = null;
    setHangupButtonDisabled(true);
    setCallButtonDisabled(false);
  };

  const sendOnClick = () => {
    sendChannel.send(sendMessage);
    setSendMessage("");
  };

  const onAnswer = (offer) => {
    setCallButtonDisabled(true);
    setHangupButtonDisabled(false);

    localPeerConnection = new RTCPeerConnection(servers, pcConstraints);
    localPeerConnection.onicecandidate = gotLocalIceCandidateAnswer;
    localPeerConnection.onaddstream = gotRemoteStream;

    createDataChannel();

    localPeerConnection.addStream(localStream);
    localPeerConnection.setRemoteDescription(offer);
    localPeerConnection.createAnswer().then(gotAnswerDescription);
  };

  const createDataChannel = () => {
    sendChannel = localPeerConnection.createDataChannel("sendDataChannel", {
      reliable: true,
    });

    sendChannel.onopen = handleSendChannelStateChange;
    sendChannel.onclose = handleSendChannelStateChange;
    localPeerConnection.ondatachannel = gotReceiveChannel;
  };

  const closeDataChannel = () => {
    sendChannel?.close();
    receiveChannel?.close();
    setSendButtonDisabled(true);
  };

  const gotLocalDescription = (offer) => {
    localPeerConnection.setLocalDescription(offer);
  };

  const gotAnswerDescription = (answer) => {
    localPeerConnection.setLocalDescription(answer);
  };

  const gotRemoteDescription = (answer) => {
    localPeerConnection.setRemoteDescription(answer);
  };

  const gotRemoteStream = (event) => {
    const remoteVideo = document.getElementById("peerPlayer");
    if (remoteVideo) remoteVideo.srcObject = event.stream;
  };

  const gotLocalIceCandidateOffer = (event) => {
    if (!event.candidate) {
      const offer = localPeerConnection.localDescription;
      sendWsMessage("send_offer", { channelName, userId, sdp: offer });
    }
  };

  const gotLocalIceCandidateAnswer = (event) => {
    if (!event.candidate) {
      const answer = localPeerConnection.localDescription;
      sendWsMessage("send_answer", { channelName, userId, sdp: answer });
    }
  };

  const gotReceiveChannel = (event) => {
    receiveChannel = event.channel;
    receiveChannel.onmessage = handleMessage;
    receiveChannel.onopen = handleReceiveChannelStateChange;
    receiveChannel.onclose = handleReceiveChannelStateChange;
  };

  const handleMessage = (event) => {
    setReceiveMessage(event.data);
    setSendMessage("");
  };

  const handleSendChannelStateChange = () => {
    setSendButtonDisabled(sendChannel.readyState !== "open");
  };

  const handleReceiveChannelStateChange = () => {
    log.debug("Receive channel state:", receiveChannel.readyState);
  };

  // ---------------- UI -----------------
  const renderHelper = () => (
    <div className="flex flex-col items-center bg-white p-6 rounded-xl shadow-md">
      <input
        className="w-60 mt-4 p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-indigo-400"
        placeholder="User ID"
        value={userId}
        onChange={(e) => setUserId(e.target.value)}
      />
      <input
        className="w-60 mt-4 p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-indigo-400"
        placeholder="Channel Name"
        value={channelName}
        onChange={(e) => setChannelName(e.target.value)}
      />
      <button
        onClick={start}
        disabled={startButtonDisabled}
        className={`w-60 mt-4 py-2 rounded-md text-white font-medium ${
          startButtonDisabled
            ? "bg-gray-400 cursor-not-allowed"
            : "bg-indigo-600 hover:bg-indigo-700"
        }`}
      >
        Start
      </button>
      <button
        onClick={join}
        disabled={joinButtonDisabled}
        className={`w-60 mt-4 py-2 rounded-md text-white font-medium ${
          joinButtonDisabled
            ? "bg-gray-400 cursor-not-allowed"
            : "bg-indigo-600 hover:bg-indigo-700"
        }`}
      >
        Join
      </button>
      <button
        onClick={callOnClick}
        disabled={callButtonDisabled}
        className={`w-60 mt-4 py-2 rounded-md text-white font-medium ${
          callButtonDisabled
            ? "bg-gray-400 cursor-not-allowed"
            : "bg-indigo-600 hover:bg-indigo-700"
        }`}
      >
        Call
      </button>
      <button
        onClick={hangupOnClick}
        disabled={hangupButtonDisabled}
        className={`w-60 mt-4 py-2 rounded-md text-white font-medium ${
          hangupButtonDisabled
            ? "bg-gray-400 cursor-not-allowed"
            : "bg-red-600 hover:bg-red-700"
        }`}
      >
        Hangup
      </button>
    </div>
  );

  const renderTextarea = () => (
    <div className="flex flex-col items-center bg-white p-6 rounded-xl shadow-md">
      <textarea
        className="w-60 mt-4 p-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-indigo-400"
        placeholder="Send message"
        value={sendMessage}
        onChange={(e) => setSendMessage(e.target.value)}
      />
      <textarea
        className="w-60 mt-4 p-2 border border-gray-200 rounded-md bg-gray-50"
        placeholder="Receive message"
        value={receiveMessage}
        readOnly
      />
      <button
        onClick={sendOnClick}
        disabled={sendButtonDisabled}
        className={`w-60 mt-4 py-2 rounded-md text-white font-medium ${
          sendButtonDisabled
            ? "bg-gray-400 cursor-not-allowed"
            : "bg-indigo-600 hover:bg-indigo-700"
        }`}
      >
        Send Message
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-8">
      <header className="text-center mb-8 max-w-3xl">
        <h1 className="text-4xl font-bold text-slate-800">WebRTC</h1>
        <p className="text-slate-600 mt-3">
          Hotelz Waithub.
        </p>
      </header>

      <div className="flex flex-wrap justify-evenly w-full max-w-5xl gap-6 mb-10">
        {renderHelper()}
        {renderTextarea()}
      </div>

      <div
        id="playerContainer"
        className="flex flex-wrap justify-center gap-6 bg-white p-6 rounded-xl shadow-md"
      >
        <video
          id="peerPlayer"
          autoPlay
          className="rounded-lg border border-gray-200 w-[320px] h-[240px] sm:w-[480px] sm:h-[360px]"
        />
        <video
          id="localPlayer"
          autoPlay
          className="rounded-lg border border-gray-200 w-[320px] h-[240px] sm:w-[480px] sm:h-[360px]"
        />
      </div>
    </div>
  );
}
