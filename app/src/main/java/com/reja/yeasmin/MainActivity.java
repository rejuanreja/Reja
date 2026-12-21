package com.reja.yeasmin;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.*;
import android.speech.tts.TextToSpeech;
import android.location.*;
import android.view.*;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.*;
import java.net.*;
import java.util.*;
import org.json.*;

public class MainActivity extends AppCompatActivity {
    private LinearLayout root, chat;
    private EditText input, apiKey;
    private TextView status, avatar;
    private TextToSpeech tts;
    private SpeechRecognizer speech;
    private String language = "bn";
    private static final int REQ_AUDIO=10, REQ_IMAGE=11, REQ_LOCATION=12;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.rgb(16,13,29));
        getWindow().setNavigationBarColor(Color.rgb(16,13,29));
        buildUi();
        tts = new TextToSpeech(this, result -> setVoiceLanguage());
        showWelcome();
    }

    private void buildUi() {
        ScrollView sc = new ScrollView(this);
        root = new LinearLayout(this); root.setOrientation(1);
        root.setPadding(18,18,18,18);
        root.setBackgroundColor(Color.rgb(16,13,29));
        sc.addView(root); setContentView(sc);

        TextView title = new TextView(this);
        title.setText("YEASMIN AI"); title.setTextColor(Color.WHITE);
        title.setTextSize(27); title.setGravity(Gravity.CENTER);
        title.setPadding(4,10,4,2); title.setTypeface(null,1); root.addView(title);

        TextView creator = new TextView(this);
        creator.setText("Created with ♥ by Reja"); creator.setTextColor(0xffBBA6FF);
        creator.setGravity(Gravity.CENTER); root.addView(creator);

        avatar = new TextView(this); avatar.setText("🌙  ◕‿◕"); avatar.setTextSize(42);
        avatar.setGravity(Gravity.CENTER); avatar.setPadding(0,18,0,8); root.addView(avatar);
        status = new TextView(this); status.setText("Ready • প্রস্তুত • तैयार");
        status.setTextColor(0xff74D9F2); status.setGravity(Gravity.CENTER); root.addView(status);

        Spinner langs = new Spinner(this);
        String[] choices={"বাংলা (Bengali)","English","हिन्दी (Hindi)"};
        ArrayAdapter<String> adapter=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,choices);
        langs.setAdapter(adapter);
        langs.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){
            public void onNothingSelected(android.widget.AdapterView<?> p){}
            public void onItemSelected(android.widget.AdapterView<?> p,View v,int pos,long id){
                language = pos==0?"bn":pos==1?"en":"hi"; setVoiceLanguage();
            }});
        root.addView(langs);

        apiKey = new EditText(this); apiKey.setSingleLine(true);
        apiKey.setHint("Gemini API Key"); apiKey.setHintTextColor(0xffA99DBF);
        apiKey.setTextColor(Color.WHITE); apiKey.setInputType(129);
        apiKey.setText(getPreferences(0).getString("gemini_key",""));
        root.addView(apiKey);
        Button saveKey=button("Save API Key"); saveKey.setOnClickListener(v->{
            getPreferences(0).edit().putString("gemini_key",apiKey.getText().toString().trim()).apply();
            toast("API key saved on this device");});
        root.addView(saveKey);

        chat = new LinearLayout(this); chat.setOrientation(1);
        chat.setPadding(4,14,4,10); root.addView(chat);

        input = new EditText(this); input.setHint("Type here / এখানে লিখুন / यहाँ लिखें");
        input.setTextColor(Color.WHITE); input.setHintTextColor(0xffA99DBF);
        input.setMinLines(2); input.setGravity(Gravity.TOP); root.addView(input);

        LinearLayout actions=new LinearLayout(this); actions.setOrientation(1); root.addView(actions);
        Button ask=button("Send / পাঠান / भेजें"); ask.setOnClickListener(v->{
            String q=input.getText().toString().trim(); if(!q.isEmpty()){input.setText(""); askGemini(q);}
        }); actions.addView(ask);
        Button mic=button("🎙 Speak / কথা বলুন / बोलें"); mic.setOnClickListener(v->startListening()); actions.addView(mic);
        Button scan=button("📷 Scan image text"); scan.setOnClickListener(v->pickImage()); actions.addView(scan);
        Button weather=button("🌤 Weather / আবহাওয়া / मौसम"); weather.setOnClickListener(v->getWeather()); actions.addView(weather);
        Button apps=button("Open installed app"); apps.setOnClickListener(v->showApps()); actions.addView(apps);
        Button tools=button("Phone permissions & tools"); tools.setOnClickListener(v->showTools()); actions.addView(tools);
        Button memory=button("View / clear memory"); memory.setOnClickListener(v->showMemory()); actions.addView(memory);
        TextView foot=new TextView(this); foot.setText("Your permissions stay under your control. SMS/WhatsApp actions always need your review.");
        foot.setTextColor(0xffA99DBF); foot.setPadding(4,16,4,16); root.addView(foot);
    }

    private Button button(String s){ Button b=new Button(this); b.setText(s); b.setTextColor(Color.WHITE);
        b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff6542B8)); return b; }

    private void showWelcome(){ addMessage("YEASMIN","নমস্কার! আমি YEASMIN AI। বাংলা, English অথবা हिन्दी-তে কথা বলো।"); }

    private void setVoiceLanguage(){
        if(tts==null)return;
        Locale loc=language.equals("bn")?new Locale("bn","IN"):language.equals("hi")?new Locale("hi","IN"):Locale.US;
        int r=tts.setLanguage(loc);
        if(r==TextToSpeech.LANG_MISSING_DATA||r==TextToSpeech.LANG_NOT_SUPPORTED)
            status.setText("Selected voice unavailable; Android default voice will be used.");
    }

    private void startListening(){
        if(!SpeechRecognizer.isRecognitionAvailable(this)){toast("Speech recognition unavailable");return;}
        if(ActivityCompat.checkSelfPermission(this,Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){
            ActivityCompat.requestPermissions(this,new String[]{Manifest.permission.RECORD_AUDIO},REQ_AUDIO);return;}
        try{
            if(speech!=null)speech.destroy();
            speech=SpeechRecognizer.createSpeechRecognizer(this);
            speech.setRecognitionListener(new RecognitionListener(){
                public void onReadyForSpeech(Bundle p){status.setText("Listening…");}
                public void onBeginningOfSpeech(){}
                public void onRmsChanged(float r){avatar.setText("🎙️  ◕‿◕");}
                public void onBufferReceived(byte[] b){}
                public void onEndOfSpeech(){status.setText("Thinking…");}
                public void onError(int e){status.setText("Mic ready");}
                public void onResults(Bundle b){ArrayList<String> a=b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if(a!=null&&!a.isEmpty())askGemini(a.get(0)); avatar.setText("🌙  ◕‿◕");}
                public void onPartialResults(Bundle b){}
                public void onEvent(int t,Bundle b){}
            });
            Intent i=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE,language.equals("bn")?"bn-IN":language.equals("hi")?"hi-IN":"en-IN");
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,false);
            speech.startListening(i);
        }catch(Exception e){toast("Could not start microphone: "+e.getMessage());}
    }

    private void askGemini(String prompt){
        addMessage("You",prompt); saveMemory("You: "+prompt);
        String key=apiKey.getText().toString().trim();
        if(key.isEmpty())key=getPreferences(0).getString("gemini_key","");
        if(key.isEmpty()){addMessage("YEASMIN","Please add your Gemini API key in Settings area above.");return;}
        final String api=key;
        status.setText("Gemini is thinking…"); avatar.setText("✨  ◕‿◕");
        new Thread(()->{
            String answer;
            try{
                URL url=new URL("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key="+
                        URLEncoder.encode(api,"UTF-8"));
                HttpURLConnection c=(HttpURLConnection)url.openConnection();
                c.setRequestMethod("POST"); c.setConnectTimeout(15000); c.setReadTimeout(30000);
                c.setDoOutput(true); c.setRequestProperty("Content-Type","application/json");
                JSONObject part=new JSONObject().put("text","Reply in "+(language.equals("bn")?"Bengali":language.equals("hi")?"Hindi":"English")+
                        ". Be helpful, concise and safe. User message: "+prompt);
                JSONObject body=new JSONObject().put("contents",new JSONArray().put(new JSONObject().put("parts",new JSONArray().put(part))));
                try(OutputStream os=c.getOutputStream()){os.write(body.toString().getBytes("UTF-8"));}
                InputStream is=(c.getResponseCode()<400)?c.getInputStream():c.getErrorStream();
                String raw=readAll(is); JSONObject j=new JSONObject(raw);
                answer=j.getJSONArray("candidates").getJSONObject(0).getJSONObject("content").getJSONArray("parts").getJSONObject(0).getString("text");
                c.disconnect();
            }catch(Exception e){answer="Connection/API error: "+e.getMessage();}
            final String out=answer;
            runOnUiThread(()->{addMessage("YEASMIN",out);saveMemory("YEASMIN: "+out);status.setText("Ready");avatar.setText("🌙  ◕‿◕");
                if(tts!=null)tts.speak(out,TextToSpeech.QUEUE_FLUSH,null,"yeasmin_reply");});
        }).start();
    }

    private String readAll(InputStream in)throws Exception{
        BufferedReader br=new BufferedReader(new InputStreamReader(in,"UTF-8"));StringBuilder s=new StringBuilder();
        String line;while((line=br.readLine())!=null)s.append(line);return s.toString();
    }
    private void addMessage(String who,String msg){
        TextView t=new TextView(this);t.setText(who+": "+msg);t.setTextColor(Color.WHITE);t.setTextSize(15);
        t.setPadding(12,10,12,10);t.setBackgroundTintList(null);chat.addView(t);
    }
    private void saveMemory(String s){
        SharedPreferences p=getPreferences(0);String old=p.getString("memory","");
        String[] lines=(old+"\n"+s).split("\n");StringBuilder b=new StringBuilder();
        for(int i=Math.max(0,lines.length-40);i<lines.length;i++)b.append(lines[i]).append("\n");
        p.edit().putString("memory",b.toString()).apply();
    }
    private void showMemory(){
        String m=getPreferences(0).getString("memory","No saved conversation yet.");
        new AlertDialog.Builder(this).setTitle("Local memory").setMessage(m)
            .setPositiveButton("Clear memory",(d,w)->getPreferences(0).edit().remove("memory").apply())
            .setNegativeButton("Close",null).show();
    }

    private void pickImage(){
        Intent i=new Intent(Intent.ACTION_PICK, MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
        startActivityForResult(i,REQ_IMAGE);
    }
    @Override protected void onActivityResult(int req,int res,Intent data){
        super.onActivityResult(req,res,data);
        if(req==REQ_IMAGE&&res==RESULT_OK&&data!=null){
            try{
                InputImage image=InputImage.fromFilePath(this,data.getData());
                TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS).process(image)
                    .addOnSuccessListener(result->{String text=result.getText();if(text.trim().isEmpty())toast("No readable text found");else askGemini("Read and explain this scanned text:\n"+text);})
                    .addOnFailureListener(e->toast("Image scan failed: "+e.getMessage()));
            }catch(Exception e){toast("Cannot read image");}
        }
    }

    private void getWeather(){
        if(ActivityCompat.checkSelfPermission(this,Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){
            ActivityCompat.requestPermissions(this,new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},REQ_LOCATION);return;}
        try{
            LocationManager lm=(LocationManager)getSystemService(LOCATION_SERVICE);
            Location l=lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            if(l==null)l=lm.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if(l==null){toast("Location unavailable. Turn on location and try again.");return;}
            final double lat=l.getLatitude(),lon=l.getLongitude();
            new Thread(()->{
                String out;
                try{
                    URL u=new URL("https://api.open-meteo.com/v1/forecast?latitude="+lat+"&longitude="+lon+"&current=temperature_2m,relative_humidity_2m,wind_speed_10m");
                    HttpURLConnection c=(HttpURLConnection)u.openConnection();c.setConnectTimeout(10000);c.setReadTimeout(10000);
                    JSONObject j=new JSONObject(readAll(c.getInputStream())).getJSONObject("current");
                    out="Temperature: "+j.getDouble("temperature_2m")+"°C\nHumidity: "+j.getInt("relative_humidity_2m")+"%\nWind: "+j.getDouble("wind_speed_10m")+" km/h";
                }catch(Exception e){out="Weather unavailable: "+e.getMessage();}
                String finalOut=out;runOnUiThread(()->addMessage("Weather",finalOut));
            }).start();
        }catch(Exception e){toast("Weather/location error");}
    }

    private void showApps(){
        Intent main=new Intent(Intent.ACTION_MAIN,null);main.addCategory(Intent.CATEGORY_LAUNCHER);
        List<android.content.pm.ResolveInfo> list=getPackageManager().queryIntentActivities(main,0);
        String[] names=new String[list.size()];for(int i=0;i<list.size();i++)names[i]=list.get(i).loadLabel(getPackageManager()).toString();
        new AlertDialog.Builder(this).setTitle("Installed apps").setItems(names,(d,w)->{
            try{String pkg=list.get(w).activityInfo.packageName;Intent launch=getPackageManager().getLaunchIntentForPackage(pkg);if(launch!=null)startActivity(launch);}
            catch(Exception e){toast("Cannot open app");}}).setNegativeButton("Close",null).show();
    }

    private void showTools(){
        String[] items={"Microphone permission","Notification access","Accessibility access","Floating assistant","Share via WhatsApp","Compose SMS","Date and time","About YEASMIN AI"};
        new AlertDialog.Builder(this).setTitle("Tools & permissions").setItems(items,(d,w)->{
            switch(w){
                case 0: ActivityCompat.requestPermissions(this,new String[]{Manifest.permission.RECORD_AUDIO},REQ_AUDIO);break;
                case 1:startActivity(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS"));break;
                case 2:startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));break;
                case 3:
                    if(!Settings.canDrawOverlays(this))startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));
                    else startService(new Intent(this,FloatingAssistantService.class));break;
                case 4: shareIntent("Hello from YEASMIN AI");break;
                case 5: startActivity(new Intent(Intent.ACTION_SENDTO,Uri.parse("smsto:")).putExtra("sms_body",""));break;
                case 6: addMessage("Time",new Date().toString());break;
                case 7: new AlertDialog.Builder(this).setMessage("YEASMIN AI\nCreated by Reja\nBengali • English • Hindi").setPositiveButton("OK",null).show();break;
            }}).show();
    }
    private void shareIntent(String text){
        Intent i=new Intent(Intent.ACTION_SEND);i.setType("text/plain");i.setPackage("com.whatsapp");i.putExtra(Intent.EXTRA_TEXT,text);
        try{startActivity(i);}catch(Exception e){toast("WhatsApp is not installed. Use Share instead.");}
    }
    private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    @Override protected void onDestroy(){if(speech!=null)speech.destroy();if(tts!=null)tts.shutdown();super.onDestroy();}
}
