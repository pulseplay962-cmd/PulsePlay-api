#!/usr/bin/env node
import dotenv from "dotenv";
dotenv.config();

// AUTO_PUBLISH defaults are resolved in services/workers/automationSettings.js,
// which the in-process loop and twitchPoller share. Do not re-default it here.
import scheduler from "../services/workers/scheduler.js";

async function main(){
  try{
    await scheduler.runOnce();
    process.exit(0);
  }catch(err){
    console.error(err);
    process.exit(1);
  }
}

main();
