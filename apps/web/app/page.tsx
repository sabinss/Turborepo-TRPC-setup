"use client";
import { api } from "../trpc/server";
import { useEffect, useState } from "react";

export default function Home() {
  const [data, setData] = useState<any>(null);

  const sendMessage = async () => {
    const data = await api.health.sendMessage.mutate({ messages: "From client" });
    console.log(data);
  }
  useEffect(() => {
    const fetchData = async () => {
      const data = await api.health.getHealth.query({ messages: "From client" });
      setData(data.message);
    }
    fetchData();
  }, []);
  return (
    <div>
      Trpc
      {data}

      <button onClick={() => sendMessage()}>Send Message</button>
    </div>
  );
}
